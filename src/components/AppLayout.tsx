import React from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { Volume2, VolumeX, Radio } from 'lucide-react';
import { MaskedMortarboardLogo } from './MaskedMortarboardLogo';
import { AvatarMask } from './AvatarMask';
import { WhispersIcon, QuadIcon, DmIcon, RadarIcon, LibraryIcon } from './icons';
import { ThemeSwitcher } from './ThemeSwitcher';
import { IconTooltip } from './IconTooltip';
import { StreakBadge } from './StreakBadge';
import { useAuth } from '../features/auth/AuthContext';
import { useSoundSettings, playHapticSound } from '../utils/sound';
import { useProximity } from '../features/proximity/ProximityContext';
import { ProximityModal, ProximitySparkToast } from '../features/proximity/ProximityModal';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  description: string;
  accentColor: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  ariaLabel: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/whispers',
    label: 'Whispers',
    shortLabel: 'Whispers',
    description: 'Short-lived photo & reel drops',
    accentColor: 'bg-[var(--accent-coral)]',
    icon: WhispersIcon,
    ariaLabel: 'Whispers: media reels',
  },
  {
    to: '/quad',
    label: 'The Quad',
    shortLabel: 'Quad',
    description: 'Campus discussions, polls & docs',
    accentColor: 'bg-[var(--accent-blue)]',
    icon: QuadIcon,
    ariaLabel: 'The Quad: campus discussion feed and polls',
  },
  {
    to: '/dms',
    label: 'Shadow DMs',
    shortLabel: 'DMs',
    description: 'Private chats & QR connect',
    accentColor: 'bg-[var(--accent-emerald)]',
    icon: DmIcon,
    ariaLabel: 'Shadow DMs: disappearing direct messages',
  },
  {
    to: '/radar',
    label: 'The Radar',
    shortLabel: 'Radar',
    description: 'Track & upvote campus issues',
    accentColor: 'bg-[var(--accent-amber)]',
    icon: RadarIcon,
    ariaLabel: 'The Radar: campus issue tracker',
  },
  {
    to: '/library',
    label: 'The Library',
    shortLabel: 'Library',
    description: 'Notes, past papers & guides',
    accentColor: 'bg-[var(--accent-sky)]',
    icon: LibraryIcon,
    ariaLabel: 'The Library: shared academic resources',
  },
];

export const AppLayout: React.FC = () => {
  const { profile, campus, openModal } = useAuth();
  const { soundEnabled, toggleSound } = useSoundSettings();
  const { enabled: proxEnabled, peers, openModal: openProxModal } = useProximity();
  const location = useLocation();
  const hideShell =
    !profile || location.pathname === '/create-profile' || location.pathname === '/delete-account';

  if (hideShell) {
    return <Outlet />;
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] transition-colors duration-200">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
          {/* Left: Brand & Campus */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <IconTooltip label="QuadAnon Home" description="Jump back to Whispers feed">
              <Link
                to="/whispers"
                aria-label="QuadAnon home"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-blue)] text-white shadow-sm transition-transform active:scale-95"
              >
                <MaskedMortarboardLogo size={24} />
              </Link>
            </IconTooltip>

            <div className="hidden min-w-0 sm:flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-extrabold tracking-tight text-[var(--text)]">
                  QuadAnon
                </span>
                <span className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-blue)] border border-[var(--border)]">
                  {campus.shortCode}
                </span>
              </div>
              <span className="truncate text-[10px] text-[var(--muted)]">{campus.name}</span>
            </div>

            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-blue)] sm:hidden">
              {campus.shortCode}
            </span>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden xs:flex">
              <StreakBadge variant="pill" />
            </div>

            {/* Nearby Spark 15cm/30s Button */}
            <IconTooltip
              label={proxEnabled ? 'Nearby Spark ON' : 'Nearby Spark'}
              description="Connect when phones stay within 15cm for 30s"
            >
              <button
                type="button"
                onClick={() => {
                  playHapticSound('click');
                  openProxModal();
                }}
                aria-label="Open Nearby Spark proximity connect"
                className={`relative inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 font-mono text-xs font-bold transition-transform active:scale-95 ${
                  proxEnabled
                    ? 'border-transparent bg-[var(--accent-emerald)] text-white shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Radio size={16} className={proxEnabled ? 'animate-pulse' : ''} />
                <span className="hidden md:inline">Nearby</span>
                {proxEnabled && peers.length > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-extrabold text-neutral-950">
                    {peers.length}
                  </span>
                )}
              </button>
            </IconTooltip>

            {/* Quiet Sound Toggle */}
            <IconTooltip
              label={soundEnabled ? 'Sound On (Quiet)' : 'Sound Muted'}
              description="Toggle subtle whisper & DM send sounds"
            >
              <button
                type="button"
                onClick={() => toggleSound()}
                aria-label={soundEnabled ? 'Mute whisper and DM sounds' : 'Enable whisper and DM sounds'}
                aria-pressed={soundEnabled}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-transform active:scale-95 ${
                  soundEnabled
                    ? 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--accent-coral)] hover:border-[var(--accent-coral)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
            </IconTooltip>

            {/* Theme Switcher: Full pill on sm+, compact cycle on mobile */}
            <div className="hidden sm:flex">
              <ThemeSwitcher />
            </div>
            <div className="flex sm:hidden">
              <ThemeSwitcher compact />
            </div>

            {/* Profile Button */}
            <IconTooltip label={`@${profile.handle}`} description="Avatar, profile & data rights">
              <button
                type="button"
                onClick={() => {
                  playHapticSound('click');
                  openModal('profile');
                }}
                aria-label={`Profile settings for @${profile.handle}`}
                className="flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2 transition-transform hover:border-[var(--border-strong)] active:scale-95"
              >
                <AvatarMask avatarStyle={profile.avatarStyle} size={26} />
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
        <Outlet />
      </main>

      {/* Floating Bottom Navigation Bar */}
      <nav
        aria-label="Main navigation"
        className="safe-bottom fixed bottom-3 left-1/2 z-40 w-[calc(100%-20px)] max-w-[540px] -translate-x-1/2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl"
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
                className="group relative flex min-h-[54px] flex-1 flex-col items-center justify-center rounded-xl px-1 outline-none"
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="bottom-nav-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className={`absolute inset-0 rounded-xl ${item.accentColor}`}
                      />
                    )}
                    <IconTooltip label={item.label} description={item.description} position="top">
                      <span
                        className={`relative z-10 flex flex-col items-center justify-center gap-0.5 transition-transform group-hover:-translate-y-0.5 ${
                          isActive ? 'text-white' : 'text-[var(--muted)] group-hover:text-[var(--text)]'
                        }`}
                      >
                        <Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
                        <span className="font-mono text-[10px] font-bold leading-none">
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
