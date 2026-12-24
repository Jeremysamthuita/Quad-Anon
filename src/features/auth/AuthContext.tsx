import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Profile, University } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import { DEFAULT_UNIVERSITIES } from '../../data/universities';

const LAUNCH_CAMPUS_ID = 'e5b7c844-3c66-41f2-95f3-7033cb21a4f1';

export const LAUNCH_CAMPUS: University = {
  id: LAUNCH_CAMPUS_ID,
  name: 'The Co-operative University of Kenya',
  shortCode: 'CUK',
  county: 'Nairobi',
  allowedEmailDomains: ['cuk.ac.ke', 'student.cuk.ac.ke'],
  isActive: true,
};

interface AuthContextType {
  profile: Profile | null;
  campus: University;
  authReady: boolean;
  authError: string | null;
  authUserId: string | null;
  isAuthenticated: boolean;
  setProfile: (profile: Profile | null) => Promise<void>;
  signOut: () => Promise<void>;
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

  // Dynamically resolve campus from profile's universityId
  const campus = React.useMemo<University>(() => {
    if (!profile?.universityId) return LAUNCH_CAMPUS;
    const found = DEFAULT_UNIVERSITIES.find((u) => u.id === profile.universityId);
    if (found) return found;
    return {
      id: profile.universityId,
      name: 'Campus Network',
      shortCode: 'CAMPUS',
      county: 'Kenya',
      allowedEmailDomains: [],
      isActive: true,
    };
  }, [profile?.universityId]);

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

  const setProfile = async (nextProfile: Profile | null) => {
    if (nextProfile === null) {
      setProfileState(null);
      safeStorage.removeItem('quadanon.profile');
      return;
    }

    let finalUserId = authUserId || nextProfile.id;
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
      const matchedCampus = DEFAULT_UNIVERSITIES.find((u) => u.id === profileToSave.universityId);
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
        setAuthUserId(currentUserId);
        setProfileState(synced);
        safeStorage.setItem('quadanon.profile', synced);
        setAuthError(null);
        return;
      }
    }

    // Local fallback persistence (only when Supabase env vars are not configured)
    setAuthUserId(profileToSave.id);
    setProfileState(profileToSave);
    safeStorage.setItem('quadanon.profile', profileToSave);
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

  return (
    <AuthContext.Provider
      value={{
        profile,
        campus,
        authReady,
        authError,
        authUserId,
        isAuthenticated: !!profile,
        setProfile,
        signOut,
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
