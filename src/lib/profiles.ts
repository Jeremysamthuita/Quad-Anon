import { isSupabaseConfigured, supabase } from './supabase';

export interface ProfilePreview {
  id: string;
  universityId: string;
  handle: string;
  avatarStyle: string;
}

export async function checkHandleAvailability(
  rawHandle: string,
  universityId?: string,
  excludeUserId?: string
): Promise<{ available: boolean; message: string; existing?: ProfilePreview | null }> {
  const clean = rawHandle.trim().replace(/^@/, '');
  if (!clean || clean.length < 3) {
    return { available: false, message: 'Handles must be at least 3 characters long.' };
  }
  if (!isSupabaseConfigured) {
    return { available: true, message: 'Available (offline mode).' };
  }

  try {
    let query = supabase
      .from('profiles')
      .select('id, university_id, handle, avatar_style')
      .ilike('handle', clean)
      .limit(5);

    if (universityId) {
      query = query.eq('university_id', universityId);
    }

    const { data, error } = await query;
    if (error) {
      return { available: true, message: 'Could not verify handle right now.' };
    }

    const conflict = (data || []).find(
      (row) => row.handle.toLowerCase() === clean.toLowerCase() && row.id !== excludeUserId
    );

    if (conflict) {
      return {
        available: false,
        message: `@${clean} is already taken. Please choose another username.`,
        existing: {
          id: conflict.id,
          universityId: conflict.university_id,
          handle: conflict.handle,
          avatarStyle: conflict.avatar_style,
        },
      };
    }

    return { available: true, message: `@${clean} is available!` };
  } catch {
    return { available: true, message: 'Could not verify handle right now.' };
  }
}

export async function lookupProfileByHandle(rawHandle: string): Promise<ProfilePreview | null> {
  const clean = rawHandle.trim().replace(/^@/, '');
  if (!clean || !isSupabaseConfigured) return null;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, university_id, handle, avatar_style')
      .ilike('handle', clean)
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return {
      id: data.id,
      universityId: data.university_id,
      handle: data.handle,
      avatarStyle: data.avatar_style,
    };
  } catch {
    return null;
  }
}

export async function searchProfilesByHandle(
  rawQuery: string,
  excludeUserId?: string
): Promise<ProfilePreview[]> {
  const clean = rawQuery.trim().replace(/^@/, '');
  if (!clean || !isSupabaseConfigured) return [];

  try {
    let query = supabase
      .from('profiles')
      .select('id, university_id, handle, avatar_style')
      .ilike('handle', `%${clean}%`)
      .order('handle', { ascending: true })
      .limit(8);

    if (excludeUserId) {
      query = query.neq('id', excludeUserId);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      universityId: row.university_id,
      handle: row.handle,
      avatarStyle: row.avatar_style,
    }));
  } catch {
    return [];
  }
}

export async function listRecentProfiles(excludeUserId?: string): Promise<ProfilePreview[]> {
  if (!isSupabaseConfigured) return [];
  try {
    let query = supabase
      .from('profiles')
      .select('id, university_id, handle, avatar_style')
      .order('created_at', { ascending: false })
      .limit(20);

    if (excludeUserId) {
      query = query.neq('id', excludeUserId);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      universityId: row.university_id,
      handle: row.handle,
      avatarStyle: row.avatar_style,
    }));
  } catch {
    return [];
  }
}

export async function fetchProfilesMap(ids: string[]): Promise<Record<string, ProfilePreview>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0 || !isSupabaseConfigured) return {};

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, university_id, handle, avatar_style')
      .in('id', unique);

    if (error || !data) return {};
    const map: Record<string, ProfilePreview> = {};
    data.forEach((row) => {
      map[row.id] = {
        id: row.id,
        universityId: row.university_id,
        handle: row.handle,
        avatarStyle: row.avatar_style,
      };
    });
    return map;
  } catch {
    return {};
  }
}

/**
 * Safely invokes the server-side purge_expired_content() RPC if permitted.
 * Fails silently so read-only/student clients never surface spurious errors.
 */
export async function triggerExpiredCleanup(): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase.rpc('purge_expired_content');
  } catch {
    // Expected if RLS or permissions restrict RPC to pg_cron/service role
  }
}

/**
 * Resolves the real public.universities.id in Supabase (by exact ID first, then short_code,
 * then first active campus) so foreign key constraints never fail if CUK already exists
 * with a different UUID.
 */
export async function resolveUniversityId(
  preferredId: string,
  shortCode?: string
): Promise<string> {
  if (!isSupabaseConfigured) return preferredId;

  try {
    const { data: byId } = await supabase
      .from('universities')
      .select('id')
      .eq('id', preferredId)
      .maybeSingle();
    if (byId?.id) return byId.id;

    if (shortCode) {
      const { data: byCode } = await supabase
        .from('universities')
        .select('id')
        .ilike('short_code', shortCode.trim())
        .maybeSingle();
      if (byCode?.id) return byCode.id;
    }

    const { data: firstActive } = await supabase
      .from('universities')
      .select('id')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (firstActive?.id) return firstActive.id;
  } catch {
    // fallback to preferredId
  }

  return preferredId;
}

/**
 * Guarantees the authenticated Supabase user has a real row in public.profiles
 * before inserting whispers, posts, DMs, issues, or library resources.
 * Fixes whispers_author_id_fkey for older locally cached profiles.
 */
export async function ensureProfileSynced(localProfile: {
  id: string;
  universityId: string;
  handle: string;
  avatarStyle: string;
  shortCode?: string;
}): Promise<{ userId: string; universityId: string; error?: string }> {
  if (!isSupabaseConfigured) {
    return { userId: localProfile.id, universityId: localProfile.universityId };
  }

  try {
    const { data: sessData } = await supabase.auth.getSession();
    let userId = sessData?.session?.user?.id;

    if (!userId) {
      const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously();
      if (anonErr || !anonData?.user?.id) {
        return {
          userId: localProfile.id,
          universityId: localProfile.universityId,
          error: anonErr?.message || 'Anonymous Sign-In is disabled in Supabase Auth → Providers.',
        };
      }
      userId = anonData.user.id;
    }

    const realUniversityId = await resolveUniversityId(
      localProfile.universityId,
      localProfile.shortCode
    );

    const { data: existing } = await supabase
      .from('profiles')
      .select('id, university_id')
      .eq('id', userId)
      .maybeSingle();

    if (existing?.id) {
      return { userId: existing.id, universityId: existing.university_id };
    }

    // Sanitize handle to match Postgres CHECK (handle ~ '^[A-Za-z0-9_]{3,24}$')
    let safeHandle = localProfile.handle.replace(/[^A-Za-z0-9_]/g, '').slice(0, 24);
    if (safeHandle.length < 3) safeHandle = `anon_${userId.slice(0, 6)}`;

    const { error: upsertErr } = await supabase.from('profiles').upsert(
      {
        id: userId,
        university_id: realUniversityId,
        handle: safeHandle,
        avatar_style: localProfile.avatarStyle || 'phantom_ghostling',
      },
      { onConflict: 'id' }
    );

    if (upsertErr) {
      return {
        userId,
        universityId: realUniversityId,
        error: upsertErr.message,
      };
    }

    return { userId, universityId: realUniversityId };
  } catch (err) {
    return {
      userId: localProfile.id,
      universityId: localProfile.universityId,
      error: err instanceof Error ? err.message : 'Could not sync profile with database.',
    };
  }
}
