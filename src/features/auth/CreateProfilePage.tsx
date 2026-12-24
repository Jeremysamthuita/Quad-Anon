import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { AVATAR_STICKER_LIBRARY } from '../../data/avatarLibrary';
import { AvatarMask } from '../../components/AvatarMask';
import { InstallAppBanner } from '../../components/InstallAppBanner';
import { fetchUniversities, DEFAULT_UNIVERSITIES } from '../../data/universities';
import {
  ONLINE_AVATAR_COLLECTIONS,
  getDiceBearAvatarUrl,
  generateRandomSeed,
} from '../../data/onlineAvatars';
import { University } from '../../types';
import {
  Building2,
  Check,
  ChevronLeft,
  Dices,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Lock,
  LogIn,
  Search,
  Sparkles,
  Upload,
  UserPlus,
} from 'lucide-react';

const reservedWords = ['admin', 'moderator', 'support', 'staff'];
const profanity = ['badword', 'spam'];
const suggestions = [
  'ghostlight',
  'quietlane',
  'skyline',
  'midnight_loop',
  'violet_glow',
  'neon_drift',
  'shadow_pulse',
  'pixel_cat',
];

const generateHandle = () => {
  const prefix = suggestions[Math.floor(Math.random() * suggestions.length)];
  const suffix = Math.floor(Math.random() * 900 + 100);
  return `${prefix}${suffix}`;
};

export const CreateProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { setProfile, signInWithCredentials, authUserId, authError } = useAuth();
  const [authMode, setAuthMode] = useState<'create' | 'signin'>('create');
  const [step, setStep] = useState<1 | 2>(1);

  // Sign In state
  const [loginHandle, setLoginHandle] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Institution state (NO pre-selected institution)
  const [institutions, setInstitutions] = useState<University[]>(DEFAULT_UNIVERSITIES);
  const [isLoadingUniversities, setIsLoadingUniversities] = useState(true);
  const [institution, setInstitution] = useState<University | null>(null);
  const [search, setSearch] = useState('');

  // Handle, Password & Avatar state
  const [handle, setHandle] = useState('');
  const [handleMessage, setHandleMessage] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatarId, setAvatarId] = useState('phantom_ghostling');

  // Avatar modes: 'presets' | 'online_hub' | 'upload'
  const [avatarMode, setAvatarMode] = useState<'presets' | 'online_hub' | 'upload'>('presets');

  // Online hub state
  const [selectedCollection, setSelectedCollection] = useState('bottts-neutral');
  const [onlineSeeds, setOnlineSeeds] = useState<string[]>(() =>
    Array.from({ length: 8 }, () => generateRandomSeed())
  );

  // Custom upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [customPngData, setCustomPngData] = useState<string | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch universities from Supabase DB on mount
  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        setIsLoadingUniversities(true);
        const data = await fetchUniversities();
        if (isMounted && data && data.length > 0) {
          setInstitutions(data);
        }
      } catch (err) {
        console.warn('Could not load universities:', err);
      } finally {
        if (isMounted) setIsLoadingUniversities(false);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  // Filtered universities based on user search
  const filteredUniversities = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return institutions;
    return institutions.filter(
      (entry) =>
        entry.name.toLowerCase().includes(query) ||
        entry.county.toLowerCase().includes(query) ||
        entry.shortCode.toLowerCase().includes(query)
    );
  }, [search, institutions]);

  const evaluateHandle = (value: string) => {
    const clean = value.trim();
    const normalized = clean.replace(/^@/, '');
    if (!normalized) return 'Choose a handle to continue.';
    if (normalized.length < 3 || normalized.length > 20) {
      return 'Handles must be 3 to 20 characters long.';
    }
    if (!/^[A-Za-z0-9_]+$/.test(normalized)) {
      return 'Use letters, numbers and underscores only.';
    }
    if (reservedWords.some((word) => normalized.toLowerCase().includes(word))) {
      return 'That handle is reserved for staff or moderation roles.';
    }
    if (profanity.includes(normalized.toLowerCase())) {
      return 'That handle is not allowed.';
    }
    return `@${normalized} looks good. Availability is checked when you save.`;
  };

  const handleInputChange = (value: string) => {
    setHandle(value);
    setHandleMessage(evaluateHandle(value));
  };

  // Shuffle online avatars
  const shuffleOnlineAvatars = () => {
    setOnlineSeeds(Array.from({ length: 8 }, () => generateRandomSeed()));
  };

  // Match avatar to typed handle
  const matchToHandle = () => {
    const clean = handle.trim().replace(/^@/, '');
    if (!clean) return;
    const url = getDiceBearAvatarUrl(selectedCollection, clean);
    setAvatarId(url);
  };

  // Device PNG Upload Handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select an image file (PNG, JPEG, or WebP).');
      return;
    }

    // Limit to 100 KB as specified
    if (file.size > 100 * 1024) {
      setUploadError(
        `File size is ${(file.size / 1024).toFixed(1)} KB. Please upload a PNG under 100 KB for optimal speed and privacy.`
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        setCustomPngData(dataUrl);
        setAvatarId(dataUrl);
      }
    };
    reader.onerror = () => {
      setUploadError('Failed to read the selected file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      await signInWithCredentials(loginHandle, loginPassword);
      navigate('/whispers', { replace: true });
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const submitProfile = async () => {
    if (!institution) {
      setSubmitError('Please choose an institution first.');
      setStep(1);
      return;
    }

    const normalizedHandle = handle.trim().replace(/^@/, '');
    const message = evaluateHandle(normalizedHandle);
    if (
      message.startsWith('Choose') ||
      message.includes('must be') ||
      message.includes('Use letters') ||
      message.includes('reserved') ||
      message.includes('not allowed')
    ) {
      setHandleMessage(message);
      return;
    }

    if (password.length < 6) {
      setSubmitError('Please set a password of at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      // Check Supabase profiles to prevent issuing a username that is already taken
      const { checkHandleAvailability } = await import('../../lib/profiles');
      const availability = await checkHandleAvailability(
        normalizedHandle,
        institution.id,
        authUserId ?? undefined
      );
      if (!availability.available) {
        setHandleMessage(availability.message);
        setSubmitError(availability.message);
        setIsSubmitting(false);
        return;
      }

      await setProfile(
        {
          id: authUserId ?? '',
          universityId: institution.id,
          handle: normalizedHandle,
          avatarStyle: avatarId,
          role: 'student',
          createdAt: new Date().toISOString(),
          bannedAt: null,
        },
        password
      );
      navigate('/whispers', { replace: true });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Could not create profile. That username may already be taken.';
      setSubmitError(msg);
      setHandleMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10 pt-8">
        <InstallAppBanner />
        {/* Account Mode Switch: Create Account vs Sign In */}
        <div className="mb-6 flex rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs shadow-sm">
          <button
            type="button"
            onClick={() => {
              setAuthMode('create');
              setLoginError(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 font-mono font-bold transition ${
              authMode === 'create'
                ? 'bg-[var(--accent-blue)] text-white shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <UserPlus size={14} /> Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setSubmitError(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 font-mono font-bold transition ${
              authMode === 'signin'
                ? 'bg-[var(--accent-emerald)] text-white shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <LogIn size={14} /> Sign In
          </button>
        </div>

        {authMode === 'signin' ? (
          <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
            <div className="mb-2">
              <h1 className="text-3xl font-extrabold text-[var(--text)]">Welcome back</h1>
              <p className="mt-1.5 text-sm text-[var(--muted)]">
                Sign in with your username and password to restore your account.
              </p>
            </div>

            {(authError || loginError) && (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--accent-crimson)]/40 bg-[var(--accent-crimson)]/10 p-3 text-xs text-[var(--accent-crimson)]"
              >
                {loginError || authError}
              </div>
            )}

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <label htmlFor="login-handle" className="text-xs font-semibold text-[var(--text)]">
                Username
              </label>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <span className="font-mono font-bold text-[var(--muted)]">@</span>
                <input
                  id="login-handle"
                  value={loginHandle}
                  onChange={(e) => setLoginHandle(e.target.value)}
                  className="w-full bg-transparent font-mono text-sm text-[var(--text)] outline-none"
                  placeholder="your_handle"
                  autoComplete="username"
                  required
                />
              </div>

              <label
                htmlFor="login-password"
                className="mt-4 block text-xs font-semibold text-[var(--text)]"
              >
                Password
              </label>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <Lock size={15} className="shrink-0 text-[var(--muted)]" />
                <input
                  id="login-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full bg-transparent text-sm text-[var(--text)] outline-none"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  className="text-[var(--muted)] hover:text-[var(--text)]"
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                >
                  {showLoginPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full rounded-2xl bg-[var(--accent-emerald)] py-3 font-mono text-sm font-extrabold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60"
            >
              {isLoggingIn ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        ) : step === 1 ? (
          <>
            <div className="mb-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--muted)]">
                Step 1 of 2
              </p>
              <h1 className="mt-3 text-3xl font-extrabold text-[var(--text)]">
                Choose your institution
              </h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Only your institution is shown. Never your name or email.
              </p>
            </div>

            {authError && (
              <div
                role="note"
                className="mb-4 rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 p-3 text-xs text-[var(--text)]"
              >
                {authError}
              </div>
            )}

            {/* Institution Search Bar */}
            <div className="relative mb-4">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                size={16}
              />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search your institution by name, code or county..."
                className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-4 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {/* University List */}
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[11px] font-semibold text-[var(--muted)] uppercase tracking-wider">
                {filteredUniversities.length}{' '}
                {filteredUniversities.length === 1 ? 'Campus' : 'Campuses'} Found
              </span>
              {institution && (
                <span className="text-[11px] text-[var(--accent)] font-medium flex items-center gap-1">
                  <Check size={12} /> {institution.shortCode} selected
                </span>
              )}
            </div>

            <div className="max-h-[380px] space-y-2 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2">
              {isLoadingUniversities && institutions.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                  Loading campus registry...
                </div>
              ) : filteredUniversities.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Building2 className="mx-auto mb-2 text-[var(--muted)]" size={24} />
                  <p className="text-sm font-semibold text-[var(--text)]">
                    No campus matches found
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Not a university student or your school isn&apos;t listed?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const pub =
                        institutions.find((u) => u.shortCode.toUpperCase() === 'PUBLIC') ||
                        DEFAULT_UNIVERSITIES[DEFAULT_UNIVERSITIES.length - 1];
                      setInstitution(pub);
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 py-2 font-mono text-xs font-bold text-white"
                  >
                    Join as Other / Non-Student (Public)
                  </button>
                </div>
              ) : (
                filteredUniversities.map((entry) => {
                  const isSelected = institution?.id === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setInstitution(entry)}
                      className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition ${
                        isSelected
                          ? 'border border-[var(--accent)] bg-[var(--primary)] text-white shadow-md'
                          : 'border border-transparent hover:bg-[var(--surface-2)]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold truncate">{entry.name}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--surface-2)] text-[var(--accent)]'
                            }`}
                          >
                            {entry.shortCode}
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 text-xs ${
                            isSelected ? 'text-violet-100' : 'text-[var(--muted)]'
                          }`}
                        >
                          {entry.county} County
                        </div>
                      </div>
                      {isSelected ? (
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[var(--primary)]">
                          <Check size={14} />
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--muted)] shrink-0">Select</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-auto pt-6">
              <button
                type="button"
                disabled={!institution}
                onClick={() => setStep(2)}
                className="w-full rounded-full bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-white shadow-lg transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {institution
                  ? `Continue with ${institution.shortCode}`
                  : 'Select an institution to continue'}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Step 2 */}
            <div className="mb-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] transition"
              >
                <ChevronLeft size={16} /> Back to institutions
              </button>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--muted)]">
                Step 2 of 2
              </p>
            </div>

            <div className="mb-4">
              <h1 className="text-2xl font-extrabold text-[var(--text)]">
                Pick a handle and avatar
              </h1>
              {institution && (
                <p className="mt-1 text-xs text-[var(--accent)] font-medium flex items-center gap-1">
                  <Building2 size={13} /> {institution.name} ({institution.shortCode})
                </p>
              )}
            </div>

            {/* Handle Card */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="handle"
                  className="text-xs font-bold uppercase tracking-wider text-[var(--text)]"
                >
                  Pseudonymous Handle
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const next = generateHandle();
                    setHandle(next);
                    setHandleMessage(evaluateHandle(next));
                  }}
                  className="rounded-full border border-[var(--border)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] transition"
                >
                  Suggest
                </button>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <span className="text-[var(--muted)] font-mono font-bold">@</span>
                <input
                  id="handle"
                  value={handle}
                  onChange={(event) => handleInputChange(event.target.value)}
                  className="w-full bg-transparent text-sm font-mono text-[var(--text)] outline-none"
                  placeholder="your_handle"
                />
              </div>
              <p className="mt-2 text-xs text-[var(--muted)]">
                {handleMessage || 'Your handle is unique within your institution.'}
              </p>
            </div>

            {/* Password Card */}
            <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="account-password"
                  className="text-xs font-bold uppercase tracking-wider text-[var(--text)]"
                >
                  Account Password
                </label>
                <span className="font-mono text-[10px] text-[var(--muted)]">Min 6 chars</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <Lock size={15} className="shrink-0 text-[var(--muted)]" />
                <input
                  id="account-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-transparent text-sm text-[var(--text)] outline-none"
                  placeholder="Create a password"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-[var(--muted)] hover:text-[var(--text)]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <Lock size={15} className="shrink-0 text-[var(--muted)]" />
                <input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-transparent text-sm text-[var(--text)] outline-none"
                  placeholder="Confirm password"
                  autoComplete="new-password"
                />
              </div>
              <p className="mt-2 text-[11px] text-[var(--muted)]">
                Used to verify ownership when you sign back in to @{handle.trim().replace(/^@/, '') || 'your_handle'}.
              </p>
            </div>

            {/* Avatar Selector Section */}
            <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AvatarMask avatarStyle={avatarId} size={36} />
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                      Your Avatar
                    </h2>
                    <span className="text-[10px] text-[var(--muted)]">
                      {avatarMode === 'presets' && 'Preset Sticker'}
                      {avatarMode === 'online_hub' && 'Online Avatar Hub (DiceBear)'}
                      {avatarMode === 'upload' && 'Custom Device PNG'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Avatar Source Tabs */}
              <div className="mb-4 flex rounded-xl bg-[var(--surface-2)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setAvatarMode('presets')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                    avatarMode === 'presets'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Sparkles size={13} />
                  <span>Stickers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAvatarMode('online_hub')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                    avatarMode === 'online_hub'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Globe size={13} />
                  <span>Online Hub</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAvatarMode('upload')}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                    avatarMode === 'upload'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Upload size={13} />
                  <span>Upload PNG</span>
                </button>
              </div>

              {/* Mode 1: Preset Stickers */}
              {avatarMode === 'presets' && (
                <div>
                  <div className="grid grid-cols-4 gap-2.5">
                    {AVATAR_STICKER_LIBRARY.map((sticker) => {
                      const selected = avatarId === sticker.id;
                      return (
                        <button
                          key={sticker.id}
                          type="button"
                          onClick={() => setAvatarId(sticker.id)}
                          className={`flex flex-col items-center justify-center rounded-xl border p-2 transition ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--surface-2)] ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]'
                              : 'border-[var(--border)] bg-[var(--surface-2)]/50 hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <AvatarMask avatarStyle={sticker.id} size={36} />
                          <span className="mt-1 text-[10px] font-medium text-[var(--text)] truncate w-full text-center">
                            {sticker.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Mode 2: Online Avatar Hub (DiceBear) */}
              {avatarMode === 'online_hub' && (
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <select
                      value={selectedCollection}
                      onChange={(e) => setSelectedCollection(e.target.value)}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none"
                    >
                      {ONLINE_AVATAR_COLLECTIONS.map((c) => (
                        <option key={c.id} value={c.style}>
                          {c.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={shuffleOnlineAvatars}
                      className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--surface)] transition"
                    >
                      <Dices size={14} /> Shuffle
                    </button>
                  </div>

                  {handle.trim() && (
                    <button
                      type="button"
                      onClick={matchToHandle}
                      className="mb-3 w-full rounded-xl border border-dashed border-[var(--accent)] bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20 transition"
                    >
                      ✨ Generate custom avatar for @{handle.trim().replace(/^@/, '')}
                    </button>
                  )}

                  <div className="grid grid-cols-4 gap-2.5">
                    {onlineSeeds.map((seed) => {
                      const url = getDiceBearAvatarUrl(selectedCollection, seed);
                      const isSelected = avatarId === url;
                      return (
                        <button
                          key={seed}
                          type="button"
                          onClick={() => setAvatarId(url)}
                          className={`flex flex-col items-center justify-center rounded-xl border p-2 transition ${
                            isSelected
                              ? 'border-[var(--accent)] bg-[var(--surface-2)] ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]'
                              : 'border-[var(--border)] bg-[var(--surface-2)]/50 hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          <AvatarMask avatarStyle={url} size={40} />
                          <span className="mt-1 text-[9px] font-mono text-[var(--muted)] truncate max-w-full">
                            {seed.split('_')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Mode 3: Upload PNG from Device */}
              {avatarMode === 'upload' && (
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileUpload}
                    className="hidden"
                  />

                  {customPngData ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--accent)] bg-[var(--surface-2)] p-4 text-center">
                      <AvatarMask
                        avatarStyle={customPngData}
                        size={64}
                        className="mb-2 shadow-md"
                      />
                      <p className="text-xs font-semibold text-[var(--text)]">
                        Custom Image Selected
                      </p>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="rounded-full bg-[var(--surface)] border border-[var(--border)] px-3 py-1 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
                        >
                          Change PNG
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomPngData(null);
                            setAvatarId('phantom_ghostling');
                          }}
                          className="rounded-full bg-danger/10 border border-danger/30 px-3 py-1 text-xs font-medium text-danger"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-2)]/40 p-6 text-center hover:border-[var(--accent)] hover:bg-[var(--surface-2)] transition"
                    >
                      <ImageIcon className="mb-2 text-[var(--accent)]" size={32} />
                      <span className="text-xs font-bold text-[var(--text)]">
                        Click to upload your PNG from device storage
                      </span>
                      <span className="mt-1 text-[11px] text-[var(--muted)]">
                        PNG, JPG, or WebP (under 100 KB)
                      </span>
                    </button>
                  )}

                  {uploadError && <p className="mt-2 text-xs text-danger">{uploadError}</p>}

                  <p className="mt-3 text-[11px] text-[var(--muted)]">
                    Use an illustration, sticker, or abstract art. Do not upload a personal photo to
                    maintain anonymity.
                  </p>
                </div>
              )}
            </div>

            {/* Submit Action */}
            <div className="mt-auto pt-6">
              <p className="mb-3 text-center text-[11px] text-[var(--muted)]">
                No email or real name is ever saved on your campus profile.
              </p>
              {submitError && (
                <p
                  role="alert"
                  className="mb-3 rounded-2xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
                >
                  {submitError}
                </p>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={submitProfile}
                className="w-full rounded-full bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-white shadow-lg transition active:scale-95 disabled:opacity-70"
              >
                {isSubmitting ? 'Creating profile...' : 'Create profile & Enter'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
