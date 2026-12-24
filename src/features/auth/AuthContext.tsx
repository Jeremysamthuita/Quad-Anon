import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Profile, University } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import { DEFAULT_UNIVERSITIES, fetchUniversities } from '../../data/universities';

const LAUNCH_CAMPUS_ID = 'e5b7c844-3c66-41f2-95f3-7033cb21a4f1';

export const LAUNCH_CAMPUS: University = {
  id: LAUNCH_CAMPUS_ID,
  name: 'The Co-operative University of Kenya',
  shortCode: 'CUK',
  county: 'Nairobi',
  allowedEmailDomains: ['cuk.ac.ke', 'student.cuk.ac.ke'],
  isActive: true,
};

const DEVICE_ID_KEY = 'quadanon.device_id';
const DEVICE_LOCKED_HANDLE_KEY = 'quadanon.device_locked_handle';
const DEVICE_LOCKED_USER_ID_KEY = 'quadanon.device_locked_user_id';
const ACCOUNT_CREDS_KEY = 'quadanon.account_creds';

async function hashPassword(handle: string, password: string): Promise<string> {
  const normalized = `${handle.trim().replace(/^@/, '').toLowerCase()}::${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(unescape(encodeURIComponent(normalized)));
}

function getOrCreateDeviceId(): string {
  const existing = safeStorage.getItem<string | null>(DEVICE_ID_KEY, null);
  if (existing) return existing;
  const generated =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  safeStorage.setItem(DEVICE_ID_KEY, generated);
  return generated;
}

interface AuthContextType {
  profile: Profile | null;
  campus: University;
  authReady: boolean;
  authError: string | null;
  authUserId: string | null;
  deviceId: string;
  lockedHandle: string | null;
  isAuthenticated: boolean;
  setProfile: (profile: Profile | null, password?: string) => Promise<void>;
  signInWithCredentials: (handle: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  activeModal: string | null;
  openModal: (modalId: string) => void;
  closeModal: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function toProfile(row: {
  id: string;
  university_id: string;
  handle: string;
  avatar_style: string;
  role: Profile['role'];
  created_at: string;
  banned_at: string | null;
}): Profile {
  return {
    id: row.id,
    universityId: row.university_id,
    handle: row.handle,
    avatarStyle: row.avatar_style,
    role: row.role,
    createdAt: row.created_at,
    bannedAt: row.banned_at,
  };
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [lockedHandle, setLockedHandle] = useState<string | null>(() =>
    safeStorage.getItem<string | null>(DEVICE_LOCKED_HANDLE_KEY, null)
  );
  const sessionIdRef = React.useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  const [universities, setUniversities] = useState<University[]>(() =>
    safeStorage.getItem<University[]>('quadanon.universities', DEFAULT_UNIVERSITIES)
  );

  // Keep live Supabase universities synced so campus.shortCode always matches DB UUIDs
  useEffect(() => {
    let cancelled = false;
    void fetchUniversities().then((list) => {
      if (cancelled || !list || list.length === 0) return;
      const merged = [...list];
      DEFAULT_UNIVERSITIES.forEach((def) => {
        if (!merged.some((u) => u.id === def.id)) {
          merged.push(def);
        }
      });
      setUniversities(merged);
      safeStorage.setItem('quadanon.universities', merged);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Direct lookup fallback if profile.universityId isn't cached yet
  useEffect(() => {
    const targetId = profile?.universityId;
    if (!targetId || !isSupabaseConfigured) return;
    if (universities.some((u) => u.id === targetId)) return;

    let cancelled = false;
    void supabase
      .from('universities')
      .select('id, name, short_code, county, allowed_email_domains, is_active')
      .eq('id', targetId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        const entry: University = {
          id: data.id,
          name: data.name,
          shortCode: data.short_code,
          county: data.county,
          allowedEmailDomains: data.allowed_email_domains ?? [],
          isActive: data.is_active,
        };
        setUniversities((prev) => {
          if (prev.some((u) => u.id === entry.id)) return prev;
          const next = [...prev, entry];
          safeStorage.setItem('quadanon.universities', next);
          return next;
        });
      });

    return () => {
      cancelled = true;
    };
  }, [profile?.universityId, universities]);

  // Dynamically resolve campus from profile's universityId
  const campus = React.useMemo<University>(() => {
    if (!profile?.universityId) return LAUNCH_CAMPUS;
    const found =
      universities.find((u) => u.id === profile.universityId) ||
      DEFAULT_UNIVERSITIES.find((u) => u.id === profile.universityId);
    if (found) return found;
    return {
      id: profile.universityId,
      name: 'Campus Network',
      shortCode: 'CAMPUS',
      county: 'Kenya',
      allowedEmailDomains: [],
      isActive: true,
    };
  }, [profile?.universityId, universities]);

  useEffect(() => {
    let isMounted = true;

    // Load any saved local profile as initial fast restore
    const localProfile = safeStorage.getItem<Profile | null>('quadanon.profile', null);
    if (localProfile && isMounted) {
      setProfileState(localProfile);
      setAuthUserId(localProfile.id);
    }

    const bootstrapAuth = async () => {
      if (!isSupabaseConfigured) {
        if (isMounted) setAuthReady(true);
        return;
      }

      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        let session = sessionData.session;
        if (!session) {
          const { data, error } = await supabase.auth.signInAnonymously();
          if (!error && data?.session) {
            session = data.session;
          }
        }

        if (session?.user) {
          if (isMounted) setAuthUserId(session.user.id);

          const { data: profileRow, error: profileError } = await supabase
            .from('profiles')
            .select('id, university_id, handle, avatar_style, role, created_at, banned_at')
            .eq('id', session.user.id)
            .maybeSingle();

          if (!profileError && profileRow && isMounted) {
            const mapped = toProfile(profileRow);
            setProfileState(mapped);
            safeStorage.setItem('quadanon.profile', mapped);
          } else if (!profileError && !profileRow && localProfile && isMounted) {
            // Profile was deleted from the database — wipe local copy & caches immediately
            safeStorage.removeItem('quadanon.profile');
            safeStorage.removeItem(DEVICE_LOCKED_HANDLE_KEY);
            safeStorage.removeItem(DEVICE_LOCKED_USER_ID_KEY);
            safeStorage.removeItem('quadanon.whispers_cache');
            safeStorage.removeItem('quadanon.posts_cache');
            safeStorage.removeItem('quadanon.hidden_posts');
            safeStorage.removeItem('quadanon.hidden_whispers');
            setLockedHandle(null);
            setProfileState(null);
            setAuthError('Your account was removed from the database.');
          }
        }
      } catch (error) {
        console.warn('Supabase auth initialization note:', error);
        // Do not block app usage if local profile exists
        if (isMounted && !localProfile) {
          const msg = error instanceof Error ? error.message : String(error);
          if (msg.toLowerCase().includes('anonymous')) {
            setAuthError(
              'Note: Anonymous sign-ins are not enabled in your Supabase Auth dashboard yet. You can still test the app locally!'
            );
          }
        }
      } finally {
        if (isMounted) setAuthReady(true);
      }
    };

    void bootstrapAuth();
    return () => {
      isMounted = false;
    };
  }, []);

  // Automatically log out and clear local caches if the profile row is deleted in the DB
  useEffect(() => {
    if (!isSupabaseConfigured || !profile?.id) return;
    const myUserId = profile.id;

    const clearDeletedLocalState = () => {
      safeStorage.removeItem('quadanon.profile');
      safeStorage.removeItem(DEVICE_LOCKED_HANDLE_KEY);
      safeStorage.removeItem(DEVICE_LOCKED_USER_ID_KEY);
      safeStorage.removeItem('quadanon.whispers_cache');
      safeStorage.removeItem('quadanon.posts_cache');
      safeStorage.removeItem('quadanon.hidden_posts');
      safeStorage.removeItem('quadanon.hidden_whispers');
      setLockedHandle(null);
      setProfileState(null);
      setAuthUserId(null);
      setAuthError('This profile was deleted from the database.');
    };

    const verifyProfileExists = async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id')
          .eq('id', myUserId)
          .maybeSingle();
        if (!error && !data) {
          clearDeletedLocalState();
        }
      } catch {
        // ignore transient network errors
      }
    };

    const channel = supabase
      .channel(`quadanon:profile-watch:${myUserId}`)
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'profiles', filter: `id=eq.${myUserId}` },
        () => clearDeletedLocalState()
      )
      .subscribe();

    const onFocus = () => void verifyProfileExists();
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      void supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  // Enforce single active device/session per account via Supabase Realtime broadcast
  useEffect(() => {
    if (!isSupabaseConfigured || !profile?.id) return;

    const myUserId = profile.id;
    const mySessionId = sessionIdRef.current;
    const claimedAt = Date.now();
    const channel = supabase.channel(`quadanon:session:${myUserId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'session_claim' }, ({ payload }) => {
        if (!payload || payload.userId !== myUserId) return;
        const otherDevice = payload.deviceId !== deviceId;
        const otherSession = payload.sessionId !== mySessionId;
        const otherIsNewer =
          typeof payload.claimedAt === 'number' && payload.claimedAt >= claimedAt;
        if ((otherDevice || otherSession) && otherIsNewer) {
          void (async () => {
            try {
              await supabase.auth.signOut();
            } catch {
              // ignore sign-out error
            }
            safeStorage.removeItem('quadanon.profile');
            setProfileState(null);
            setAuthUserId(null);
            setAuthError(
              'Your account was signed in on another device. Only one active device is allowed at a time.'
            );
          })();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.send({
            type: 'broadcast',
            event: 'session_claim',
            payload: { userId: myUserId, deviceId, sessionId: mySessionId, claimedAt },
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [deviceId, profile?.id]);

  const setProfile = async (nextProfile: Profile | null, password?: string) => {
    if (nextProfile === null) {
      setProfileState(null);
      safeStorage.removeItem('quadanon.profile');
      return;
    }

    // One username account per device: block creating or switching to a different handle
    const existingLockedHandle = safeStorage.getItem<string | null>(DEVICE_LOCKED_HANDLE_KEY, null);
    const existingLockedUserId = safeStorage.getItem<string | null>(
      DEVICE_LOCKED_USER_ID_KEY,
      null
    );
    const normalizedNextHandle = nextProfile.handle.trim().toLowerCase();
    if (
      existingLockedHandle &&
      existingLockedHandle.trim().toLowerCase() !== normalizedNextHandle
    ) {
      const msg = `This device is already linked to @${existingLockedHandle}. Only one username account is allowed per device.`;
      setAuthError(msg);
      throw new Error(msg);
    }

    let finalUserId = authUserId || existingLockedUserId || nextProfile.id;
    if (!finalUserId) {
      finalUserId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `usr_${Date.now()}`;
    }

    const profileToSave: Profile = {
      ...nextProfile,
      id: finalUserId,
    };

    const savePasswordCredential = async (handleValue: string) => {
      if (!password) return;
      const hash = await hashPassword(handleValue, password);
      const creds = safeStorage.getItem<Record<string, string>>(ACCOUNT_CREDS_KEY, {});
      creds[handleValue.trim().replace(/^@/, '').toLowerCase()] = hash;
      safeStorage.setItem(ACCOUNT_CREDS_KEY, creds);
    };

    // Persist profile to Supabase so profiles, whispers, posts, and DMs share a real auth.users FK
    if (isSupabaseConfigured) {
      let currentUserId = authUserId;
      try {
        const { data: sessData } = await supabase.auth.getSession();
        if (sessData?.session?.user) {
          currentUserId = sessData.session.user.id;
        } else {
          const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
          if (anonError) {
            throw new Error(
              `Supabase Anonymous Sign-In failed: ${anonError.message}. Enable Anonymous Sign-Ins under Supabase Dashboard → Authentication → Providers.`
            );
          }
          if (anonData?.user) currentUserId = anonData.user.id;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setAuthError(msg);
        throw new Error(msg);
      }

      if (!currentUserId) {
        const msg =
          'No active Supabase Auth session. Enable Anonymous Sign-Ins in Supabase Dashboard → Authentication → Providers.';
        setAuthError(msg);
        throw new Error(msg);
      }

      const { resolveUniversityId } = await import('../../lib/profiles');
      const matchedCampus =
        universities.find((u) => u.id === profileToSave.universityId) ||
        DEFAULT_UNIVERSITIES.find((u) => u.id === profileToSave.universityId);
      const realUniversityId = await resolveUniversityId(
        profileToSave.universityId,
        matchedCampus?.shortCode
      );
      profileToSave.id = currentUserId;
      profileToSave.universityId = realUniversityId;
      const { data, error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: currentUserId,
            university_id: realUniversityId,
            handle: profileToSave.handle,
            avatar_style: profileToSave.avatarStyle,
          },
          { onConflict: 'id' }
        )
        .select('id, university_id, handle, avatar_style, role, created_at, banned_at')
        .single();

      if (error) {
        if (error.code === '23505' || error.message.toLowerCase().includes('duplicate')) {
          throw new Error(
            `@${profileToSave.handle} is already taken. Please choose another username.`
          );
        }
        const msg = `Database profile save failed (${error.code || 'error'}): ${error.message}`;
        setAuthError(msg);
        throw new Error(msg);
      }

      if (data) {
        const synced = toProfile(data);
        await savePasswordCredential(synced.handle);
        setAuthUserId(currentUserId);
        setProfileState(synced);
        safeStorage.setItem('quadanon.profile', synced);
        safeStorage.setItem(DEVICE_LOCKED_HANDLE_KEY, synced.handle);
        safeStorage.setItem(DEVICE_LOCKED_USER_ID_KEY, synced.id);
        setLockedHandle(synced.handle);
        setAuthError(null);
        return;
      }
    }

    // Local fallback persistence (only when Supabase env vars are not configured)
    await savePasswordCredential(profileToSave.handle);
    setAuthUserId(profileToSave.id);
    setProfileState(profileToSave);
    safeStorage.setItem('quadanon.profile', profileToSave);
    safeStorage.setItem(DEVICE_LOCKED_HANDLE_KEY, profileToSave.handle);
    safeStorage.setItem(DEVICE_LOCKED_USER_ID_KEY, profileToSave.id);
    setLockedHandle(profileToSave.handle);
    setAuthError(null);
  };

  const signInWithCredentials = async (handleInput: string, passwordInput: string) => {
    const cleanHandle = handleInput.trim().replace(/^@/, '');
    const normalized = cleanHandle.toLowerCase();
    if (!cleanHandle) {
      throw new Error('Enter your @handle to sign in.');
    }
    if (!passwordInput || passwordInput.length < 6) {
      throw new Error('Enter your password (at least 6 characters).');
    }

    const creds = safeStorage.getItem<Record<string, string>>(ACCOUNT_CREDS_KEY, {});
    const savedHash = creds[normalized];
    const enteredHash = await hashPassword(cleanHandle, passwordInput);

    if (savedHash && savedHash !== enteredHash) {
      throw new Error('Incorrect password for that username.');
    }

    if (isSupabaseConfigured) {
      const { data: profileRow, error } = await supabase
        .from('profiles')
        .select('id, university_id, handle, avatar_style, role, created_at, banned_at')
        .ilike('handle', cleanHandle)
        .maybeSingle();

      if (error) {
        throw new Error(`Could not sign in right now: ${error.message}`);
      }
      if (!profileRow) {
        // Profile does not exist or was deleted in DB
        throw new Error(`Account @${cleanHandle} was not found. It may have been deleted.`);
      }

      if (!savedHash) {
        throw new Error(
          `No password is saved for @${cleanHandle} on this device. Please verify from the original device or create a new account.`
        );
      }

      const mapped = toProfile(profileRow);
      setAuthUserId(mapped.id);
      setProfileState(mapped);
      safeStorage.setItem('quadanon.profile', mapped);
      safeStorage.setItem(DEVICE_LOCKED_HANDLE_KEY, mapped.handle);
      safeStorage.setItem(DEVICE_LOCKED_USER_ID_KEY, mapped.id);
      setLockedHandle(mapped.handle);
      setAuthError(null);
      return;
    }

    if (!savedHash) {
      throw new Error(`Account @${cleanHandle} was not found on this device.`);
    }
    const localProfile = safeStorage.getItem<Profile | null>('quadanon.profile', null);
    if (!localProfile || localProfile.handle.toLowerCase() !== normalized) {
      throw new Error(`Account @${cleanHandle} was not found.`);
    }
    setAuthUserId(localProfile.id);
    setProfileState(localProfile);
    setAuthError(null);
  };

  const signOut = async () => {
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch (e) {
        console.warn('Sign out notice:', e);
      }
    }
    safeStorage.removeItem('quadanon.profile');
    setProfileState(null);
    setAuthUserId(null);
  };

  const deleteAccount = async () => {
    const targetUserId = profile?.id || authUserId;
    if (isSupabaseConfigured && targetUserId) {
      // Snapshot anonymized weekly/monthly Radar summaries before deleting all user records
      const { archiveUserRadarSignals } = await import('../../lib/radarArchive');
      await archiveUserRadarSignals(targetUserId, campus.shortCode);

      // 1. Try atomic SECURITY DEFINER RPC (deletes profile, all data, and auth.users row)
      let rpcDeleted = false;
      try {
        const rpcFn = supabase.rpc.bind(supabase) as (
          fn: string
        ) => Promise<{ error: { message?: string } | null }>;
        const { error: rpcErr } = await rpcFn('delete_my_account');
        if (!rpcErr) {
          rpcDeleted = true;
        }
      } catch {
        // Fallback to direct table deletes below if RPC isn't installed yet
      }

      // 2. Fallback: explicitly remove all rows owned by this user in FK-safe order
      if (!rpcDeleted) {
        const cleanupTasks = [
          supabase.from('messages').delete().eq('sender_id', targetUserId),
          supabase.from('conversation_members').delete().eq('user_id', targetUserId),
          supabase.from('whisper_reactions').delete().eq('user_id', targetUserId),
          supabase.from('whisper_comments').delete().eq('author_id', targetUserId),
          supabase.from('whispers').delete().eq('author_id', targetUserId),
          supabase.from('post_reactions').delete().eq('user_id', targetUserId),
          supabase.from('comments').delete().eq('author_id', targetUserId),
          supabase.from('posts').delete().eq('author_id', targetUserId),
          supabase.from('issue_upvotes').delete().eq('user_id', targetUserId),
          supabase.from('issue_comments').delete().eq('author_id', targetUserId),
          supabase.from('issues').delete().eq('author_id', targetUserId),
          supabase.from('resource_votes').delete().eq('user_id', targetUserId),
          supabase.from('resource_downloads').delete().eq('user_id', targetUserId),
          supabase.from('resources').delete().eq('author_id', targetUserId),
        ];
        await Promise.allSettled(cleanupTasks);

        const { error: profErr } = await supabase.from('profiles').delete().eq('id', targetUserId);
        if (profErr) {
          throw new Error(`Could not delete profile from database: ${profErr.message}`);
        }
      }

      try {
        await supabase.auth.signOut();
      } catch {
        // ignore sign-out error after account deletion
      }
    }

    // Clear all local user state, caches, and device lock so this device is completely reset
    const deletedHandle = profile?.handle?.trim().replace(/^@/, '').toLowerCase();
    if (deletedHandle) {
      const creds = safeStorage.getItem<Record<string, string>>(ACCOUNT_CREDS_KEY, {});
      delete creds[deletedHandle];
      safeStorage.setItem(ACCOUNT_CREDS_KEY, creds);
    }
    safeStorage.removeItem('quadanon.profile');
    safeStorage.removeItem(DEVICE_LOCKED_HANDLE_KEY);
    safeStorage.removeItem(DEVICE_LOCKED_USER_ID_KEY);
    safeStorage.removeItem('quadanon.whispers_cache');
    safeStorage.removeItem('quadanon.posts_cache');
    safeStorage.removeItem('quadanon.hidden_posts');
    safeStorage.removeItem('quadanon.hidden_whispers');
    setLockedHandle(null);
    setProfileState(null);
    setAuthUserId(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        campus,
        authReady,
        authError,
        authUserId,
        deviceId,
        lockedHandle,
        isAuthenticated: !!profile,
        setProfile,
        signInWithCredentials,
        signOut,
        deleteAccount,
        activeModal,
        openModal: (modalId) => setActiveModal(modalId),
        closeModal: () => setActiveModal(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
