import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { Volume2, VolumeX, Radio } from 'lucide-react';
import { MaskedMortarboardLogo } from './MaskedMortarboardLogo';
import { AvatarMask } from './AvatarMask';
import { WhispersIcon, QuadIcon, DmIcon, RadarIcon, LibraryIcon } from './icons';
import { ThemeSwitcher } from './ThemeSwitcher';
import { IconTooltip } from './IconTooltip';
import { StreakBadge } from './StreakBadge';
import { OfflineStatusPill } from './OfflineStatusPill';
import { InstallAppBanner } from './InstallAppBanner';
import { useAuth } from '../features/auth/AuthContext';
import { useSoundSettings, playHapticSound, installAudioUnlock } from '../utils/sound';
import { useProximity } from '../features/proximity/ProximityContext';
import { ProximityModal, ProximitySparkToast } from '../features/proximity/ProximityModal';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  description: string;
  bulbColor: string;
  activeText: string;
  lampShadow: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  ariaLabel: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/whispers',
    label: 'Whispers & Stories',
    shortLabel: 'Whispers',
    description: '24h Stories (video/audio/photo) & anonymous Whispers',
    bulbColor: 'bg-[var(--accent-coral)]',
    activeText: 'text-[var(--accent-coral)]',
    lampShadow: 'shadow-[0_4px_18px_4px_rgba(244,91,105,0.45)]',
    icon: WhispersIcon,
    ariaLabel: 'Whispers and Stories',
  },
  {
    to: '/quad',
    label: 'The Quad',
    shortLabel: 'Quad',
    description: 'Campus discussions, polls & hot takes',
    bulbColor: 'bg-[var(--accent-blue)]',
    activeText: 'text-[var(--accent-blue)]',
    lampShadow: 'shadow-[0_4px_18px_4px_rgba(45,125,246,0.45)]',
    icon: QuadIcon,
    ariaLabel: 'The Quad: campus discussion feed and polls',
  },
  {
    to: '/dms',
    label: 'Shadow DMs',
    shortLabel: 'DMs',
    description: 'Private chats & QR connect',
    bulbColor: 'bg-[var(--accent-emerald)]',
    activeText: 'text-[var(--accent-emerald)]',
    lampShadow: 'shadow-[0_4px_18px_4px_rgba(16,185,129,0.45)]',
    icon: DmIcon,
    ariaLabel: 'Shadow DMs: disappearing direct messages',
  },
  {
    to: '/radar',
    label: 'The Radar',
    shortLabel: 'Radar',
    description: 'Weekly & monthly campus sentiment tracker',
    bulbColor: 'bg-[var(--accent-amber)]',
    activeText: 'text-[var(--accent-amber)]',
    lampShadow: 'shadow-[0_4px_18px_4px_rgba(245,158,11,0.5)]',
    icon: RadarIcon,
    ariaLabel: 'The Radar: campus sentiment and issue tracker',
  },
  {
    to: '/library',
    label: 'The Library',
    shortLabel: 'Library',
    description: 'Shared notes, past papers & guides',
    bulbColor: 'bg-[var(--accent-sky)]',
    activeText: 'text-[var(--accent-sky)]',
    lampShadow: 'shadow-[0_4px_18px_4px_rgba(14,165,233,0.45)]',
    icon: LibraryIcon,
    ariaLabel: 'The Library: shared academic resources',
  },
];

const SEEN_KEY = (name: string) => `quadanon.seen_${name}_at`;

function getSeenTimestamp(name: string): string {
  try {
    return (
      localStorage.getItem(SEEN_KEY(name)) ||
      new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    );
  } catch {
    return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  }
}

function markSeenNow(name: string): void {
  try {
    localStorage.setItem(SEEN_KEY(name), new Date().toISOString());
  } catch {
    // ignore storage errors
  }
}

export const AppLayout: React.FC = () => {
  const { profile, campus, openModal } = useAuth();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const { enabled: proxEnabled, peers, openModal: openProxModal } = useProximity();
  const location = useLocation();
  const hideShell =
    !profile || location.pathname === '/create-profile' || location.pathname === '/delete-account';

  const [navBadges, setNavBadges] = useState<Record<string, number>>({});
  const prevBadgesRef = useRef<Record<string, number> | null>(null);

  useEffect(() => {
    installAudioUnlock();
  }, []);

  useEffect(() => {
    if (hideShell || !profile) return;
    if (location.pathname.startsWith('/whispers')) {
      markSeenNow('whispers');
      setNavBadges((prev) => ({ ...prev, '/whispers': 0 }));
    } else if (location.pathname.startsWith('/quad')) {
      markSeenNow('quad');
      setNavBadges((prev) => ({ ...prev, '/quad': 0 }));
    } else if (location.pathname.startsWith('/radar')) {
      markSeenNow('radar');
      setNavBadges((prev) => ({ ...prev, '/radar': 0 }));
    } else if (location.pathname.startsWith('/library')) {
      markSeenNow('library');
      setNavBadges((prev) => ({ ...prev, '/library': 0 }));
    }
  }, [hideShell, location.pathname, profile]);

  useEffect(() => {
    if (hideShell || !isSupabaseConfigured || !profile) return;

    const refreshBadges = async () => {
      try {
        const nowIso = new Date().toISOString();
        const { data: myMemberships } = await supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', profile.id);
        const convIds = (myMemberships || []).map((m) => m.conversation_id);

        let unreadDms = 0;
        if (convIds.length > 0) {
          const { count } = await supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .in('conversation_id', convIds)
            .neq('sender_id', profile.id)
            .is('read_at', null)
            .gt('expires_at', nowIso);
          unreadDms = count || 0;
        }

        const onWhispers = location.pathname.startsWith('/whispers');
        const onQuad = location.pathname.startsWith('/quad');
        const onRadar = location.pathname.startsWith('/radar');
        const onLibrary = location.pathname.startsWith('/library');

        const [wRes, qRes, rRes, lRes] = await Promise.all([
          onWhispers
            ? Promise.resolve({ count: 0 })
            : supabase
                .from('whispers')
                .select('id', { count: 'exact', head: true })
                .gt('expires_at', nowIso)
                .gt('created_at', getSeenTimestamp('whispers')),
          onQuad
            ? Promise.resolve({ count: 0 })
            : supabase
                .from('posts')
                .select('id', { count: 'exact', head: true })
                .gt('expires_at', nowIso)
                .gt('created_at', getSeenTimestamp('quad')),
          onRadar
            ? Promise.resolve({ count: 0 })
            : supabase
                .from('issues')
                .select('id', { count: 'exact', head: true })
                .gt('created_at', getSeenTimestamp('radar')),
          onLibrary
            ? Promise.resolve({ count: 0 })
            : supabase
                .from('resources')
                .select('id', { count: 'exact', head: true })
                .gt('created_at', getSeenTimestamp('library')),
        ]);

        const nextBadges: Record<string, number> = {
          '/dms': unreadDms,
          '/whispers': onWhispers ? 0 : wRes.count || 0,
          '/quad': onQuad ? 0 : qRes.count || 0,
          '/radar': onRadar ? 0 : rRes.count || 0,
          '/library': onLibrary ? 0 : lRes.count || 0,
        };

        if (prevBadgesRef.current) {
          const prev = prevBadgesRef.current;
          const dmIncreased = nextBadges['/dms'] > (prev['/dms'] || 0);
          const otherIncreased = ['/whispers', '/quad', '/radar', '/library'].some(
            (key) => nextBadges[key] > (prev[key] || 0)
          );
          if (dmIncreased) {
            playHapticSound('dm');
          } else if (otherIncreased) {
            playHapticSound('notify');
          }
        }
        prevBadgesRef.current = nextBadges;

        setNavBadges(nextBadges);
      } catch {
        // ignore transient badge polling failures
      }
    };

    void refreshBadges();
    const timer = window.setInterval(() => void refreshBadges(), 2000);
    const channel = supabase
      .channel('applayout-live-badges')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'whispers' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'issues' }, () => {
        void refreshBadges();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'resources' }, () => {
        void refreshBadges();
      })
      .subscribe();

    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [hideShell, location.pathname, profile]);

  if (hideShell) {
    return <Outlet />;
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] transition-colors duration-200">
      {/* Top Sticky Header — standalone borderless icons, compact mobile fit */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          {/* Left: Standalone Ringed Brand Logo & Campus */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <IconTooltip label="QuadAnon Home" description="Jump back to Whispers & Stories">
              <Link
                to="/whispers"
                aria-label="QuadAnon home"
                className="flex shrink-0 items-center justify-center rounded-full text-[var(--text)] transition-transform hover:scale-105 active:scale-95"
              >
                <MaskedMortarboardLogo size={34} />
              </Link>
            </IconTooltip>

            <div className="hidden min-w-0 sm:flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-extrabold tracking-tight text-[var(--text)]">
                  QuadAnon
                </span>
                <span className="font-mono text-[10px] font-bold text-[var(--accent-blue)]">
                  {campus.shortCode}
                </span>
              </div>
              <span className="truncate text-[10px] text-[var(--muted)]">{campus.name}</span>
            </div>

            <span className="inline truncate font-mono text-[10px] font-extrabold text-[var(--accent-blue)] sm:hidden">
              {campus.shortCode}
            </span>
          </div>

          {/* Right: Standalone Borderless Icons */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <OfflineStatusPill />

            <div className="hidden sm:flex">
              <StreakBadge variant="pill" />
            </div>

            {/* Nearby Spark Icon (standalone) */}
            <IconTooltip
              label={proxEnabled ? 'Nearby Spark ON' : 'Nearby Spark'}
              description="Instant detection with chime when phones are close"
            >
              <button
                type="button"
                onClick={() => {
                  playHapticSound('click');
                  openProxModal();
                }}
                aria-label="Open Nearby Spark proximity connect"
                className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90 md:w-auto md:gap-1 md:px-1 ${
                  proxEnabled
                    ? 'text-[var(--accent-emerald)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Radio size={18} className={proxEnabled ? 'animate-pulse' : ''} />
                <span className="hidden font-mono text-xs font-bold md:inline">Nearby</span>
                {proxEnabled && peers.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent-emerald)] px-0.5 text-[9px] font-extrabold text-white">
                    {peers.length}
                  </span>
                )}
              </button>
            </IconTooltip>

            {/* Quiet Sound Toggle (standalone) */}
            <IconTooltip
              label={soundEnabled ? 'Sound On (Quiet)' : 'Sound Muted'}
              description="Toggle subtle whisper & DM send sounds"
            >
              <button
                type="button"
                onClick={() => toggleSound()}
                aria-label={
                  soundEnabled ? 'Mute whisper and DM sounds' : 'Enable whisper and DM sounds'
                }
                aria-pressed={soundEnabled}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90 ${
                  soundEnabled
                    ? 'text-[var(--accent-coral)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            </IconTooltip>

            {/* Theme Switcher */}
            <div className="hidden sm:flex">
              <ThemeSwitcher />
            </div>
            <div className="flex sm:hidden">
              <ThemeSwitcher compact />
            </div>

            {/* Profile Avatar (standalone) */}
            <IconTooltip label={`@${profile.handle}`} description="Avatar, profile & data rights">
              <button
                type="button"
                onClick={() => {
                  playHapticSound('click');
                  openModal('profile');
                }}
                aria-label={`Profile settings for @${profile.handle}`}
                className="flex shrink-0 items-center gap-1.5 rounded-full p-0.5 transition-transform hover:scale-105 active:scale-90"
              >
                <AvatarMask avatarStyle={profile.avatarStyle} size={28} />
                <span className="hidden max-w-[92px] truncate font-mono text-xs font-semibold text-[var(--text)] lg:inline">
                  @{profile.handle}
                </span>
              </button>
            </IconTooltip>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-6 sm:pt-6">
        <InstallAppBanner />
        <Outlet />
      </main>

      {/* Floating Bottom Navigation Bar with Study-Lamp Bulb Illumination */}
      <nav
        aria-label="Main navigation"
        className="safe-bottom fixed bottom-3 left-1/2 z-40 w-[calc(100%-20px)] max-w-[540px] -translate-x-1/2 overflow-visible rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 px-2 py-1 shadow-xl backdrop-blur-md"
      >
        <div className="flex items-stretch gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => playHapticSound('click')}
                aria-label={item.ariaLabel}
                className="group relative flex min-h-[56px] flex-1 flex-col items-center justify-center rounded-xl px-1 outline-none"
              >
                {({ isActive }) => (
                  <>
                    {/* Overhead Study-Lamp Bulb & Light Beam (no solid pill background) */}
                    {isActive && (
                      <motion.div
                        layoutId="nav-study-lamp"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 flex flex-col items-center"
                      >
                        {/* Tiny study-lamp bulb bar */}
                        <span
                          className={`block h-1 w-9 rounded-full ${item.bulbColor} ${item.lampShadow}`}
                        />
                        {/* Subtle lamp beam halo shining downward onto active icon */}
                        <span
                          className={`-mt-0.5 block h-7 w-12 rounded-b-full opacity-20 blur-md ${item.bulbColor}`}
                        />
                      </motion.div>
                    )}

                    {/* Gentle hover lamp dot when inactive */}
                    {!isActive && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute top-0 left-1/2 h-1 w-0 -translate-x-1/2 rounded-full opacity-0 transition-all duration-200 group-hover:w-5 group-hover:opacity-60 ${item.bulbColor}`}
                      />
                    )}

                    <IconTooltip label={item.label} description={item.description} position="top">
                      <span
                        className={`relative z-10 flex flex-col items-center justify-center gap-1 transition-all duration-200 group-hover:-translate-y-0.5 ${
                          isActive
                            ? `${item.activeText} drop-shadow-sm`
                            : 'text-[var(--muted)] group-hover:text-[var(--text)]'
                        }`}
                      >
                        <span className="relative inline-flex">
                          <Icon size={21} strokeWidth={isActive ? 2.5 : 1.9} />
                          {(navBadges[item.to] || 0) > 0 && (
                            <span
                              aria-label={`${navBadges[item.to]} new notifications`}
                              className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-extrabold text-white shadow-sm ${
                                item.to === '/dms' ? 'bg-[var(--accent-crimson)]' : item.bulbColor
                              }`}
                            >
                              {navBadges[item.to] > 99 ? '99+' : navBadges[item.to]}
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-mono text-[10px] leading-none ${
                            isActive ? 'font-extrabold' : 'font-semibold'
                          }`}
                        >
                          {item.shortLabel}
                        </span>
                      </span>
                    </IconTooltip>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Global Proximity Spark Modal & Live Mutual Notification Toast */}
      <ProximityModal />
      <ProximitySparkToast />
    </div>
  );
};
