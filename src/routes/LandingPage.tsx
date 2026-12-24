import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Film,
  MessageSquare,
  Send,
  QrCode,
  Radio,
  Smartphone,
  Flame,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MaskedMortarboardLogo } from '../components/MaskedMortarboardLogo';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { IconTooltip } from '../components/IconTooltip';
import { useAuth } from '../features/auth/AuthContext';
import { playHapticSound, useSoundSettings } from '../utils/sound';

const FEATURE_CARDS = [
  {
    icon: Film,
    title: 'Whispers',
    desc: 'Photo & moment drops that vanish on your timer.',
    bg: 'bg-[var(--accent-coral)]',
    text: 'text-white',
  },
  {
    icon: MessageSquare,
    title: 'The Quad',
    desc: 'Campus polls, hot takes, and shared lecture docs.',
    bg: 'bg-[var(--accent-blue)]',
    text: 'text-white',
  },
  {
    icon: Send,
    title: 'Shadow DMs',
    desc: 'Private ephemeral chats with shake-to-throw send.',
    bg: 'bg-[var(--accent-emerald)]',
    text: 'text-white',
  },
  {
    icon: QrCode,
    title: 'QR Connect',
    desc: 'Scan a friend’s code instead of typing handles.',
    bg: 'bg-[var(--accent-sky)]',
    text: 'text-white',
  },
  {
    icon: Radio,
    title: 'Nearby Spark',
    desc: 'Hold close (15cm · 30s) to spark a cute mutual connect.',
    bg: 'bg-[var(--accent-amber)]',
    text: 'text-neutral-950',
  },
  {
    icon: Flame,
    title: 'Live Streaks',
    desc: 'Animated reactions and daily campus momentum.',
    bg: 'bg-[var(--accent-crimson)]',
    text: 'text-white',
  },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, authReady } = useAuth();
  const { soundEnabled, toggleSound } = useSoundSettings();

  const enter = () => {
    if (!authReady) return;
    playHapticSound('send');
    navigate(profile ? '/whispers' : '/create-profile', { replace: true });
  };

  return (
    <main className="relative flex min-h-screen flex-col overflow-x-hidden bg-[var(--bg)] text-[var(--text)] transition-colors duration-200">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-8">
        <div className="flex items-center gap-2.5">
          <MaskedMortarboardLogo size={40} className="text-[var(--text)]" />
          <span className="font-mono text-sm font-extrabold tracking-tight text-[var(--text)]">
            QuadAnon
          </span>
        </div>

        <div className="flex items-center gap-2">
          <IconTooltip
            label={soundEnabled ? 'Sound On' : 'Sound Off'}
            description="Quiet audio for whispers & DMs"
          >
            <button
              type="button"
              onClick={() => toggleSound()}
              aria-label="Toggle quiet sound"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent-coral)]"
            >
              {soundEnabled ? (
                <Volume2 size={17} className="text-[var(--accent-coral)]" />
              ) : (
                <VolumeX size={17} className="text-[var(--muted)]" />
              )}
            </button>
          </IconTooltip>
          <ThemeSwitcher />
        </div>
      </header>

      {/* Main Welcome Hero */}
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 pb-14 pt-6 sm:px-8">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12">
          {/* Left Copy Column */}
          <div className="lg:col-span-7 text-center lg:text-left">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-mono text-[11px] font-bold text-[var(--accent-emerald)] shadow-sm"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent-emerald)] opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent-emerald)]" />
              </span>
              Welcome to Your Campus Space
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.06 }}
              className="mt-5 text-4xl font-black leading-[1.08] tracking-tight text-[var(--text)] sm:text-5xl lg:text-6xl"
            >
              Speak freely.{' '}
              <span className="inline-block rounded-2xl bg-[var(--accent-coral)] px-3 py-0.5 text-white">
                Whisper
              </span>{' '}
              fast. Connect{' '}
              <span className="inline-block rounded-2xl bg-[var(--accent-blue)] px-3 py-0.5 text-white">
                real.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14 }}
              className="mx-auto mt-5 max-w-xl text-sm leading-6 text-[var(--muted)] sm:text-base lg:mx-0"
            >
              A vibrant, pseudonymous campus network built for real student life. Drop short-lived
              Whispers, debate on The Quad, scan QR codes into Shadow DMs, shake your phone to throw
              a message, and spark mutual connections nearby.
            </motion.p>

            {/* Primary CTA + Trust badges */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.22 }}
              className="mt-8 flex flex-col items-center gap-3 sm:flex-row lg:justify-start justify-center"
            >
              <motion.button
                type="button"
                onClick={enter}
                disabled={!authReady}
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                className="inline-flex min-h-[52px] w-full sm:w-auto items-center justify-center gap-2.5 rounded-full bg-[var(--accent-blue)] px-8 py-3.5 font-mono text-sm font-extrabold text-white shadow-lg disabled:cursor-wait disabled:opacity-70"
              >
                <span>
                  {authReady
                    ? profile
                      ? 'Open Campus Feed'
                      : 'Enter QuadAnon'
                    : 'Checking session...'}
                </span>
                <ArrowRight size={18} />
              </motion.button>

              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-mono text-xs font-semibold text-[var(--muted)]">
                <ShieldCheck size={15} className="text-[var(--accent-emerald)]" />
                <span>Pseudonymous · No real names</span>
              </div>
            </motion.div>

            {/* Shake hint pill */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="mt-6 inline-flex items-center gap-2 font-mono text-[11px] text-[var(--muted)]"
            >
              <Smartphone size={14} className="text-[var(--accent-amber)]" />
              <span>Tip: Shake your phone to throw a Whisper or DM, or tap the icon.</span>
            </motion.div>
          </div>

          {/* Right Animated Solid Feature Grid */}
          <div className="lg:col-span-5">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {FEATURE_CARDS.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.title}
                    initial={{ opacity: 0, y: 20, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 320,
                      damping: 24,
                      delay: 0.1 + idx * 0.06,
                    }}
                    whileHover={{ y: -5, rotate: idx % 2 === 0 ? -1 : 1 }}
                    className={`rounded-3xl p-4 sm:p-5 shadow-md ${card.bg} ${card.text}`}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-black/15">
                      <Icon size={20} strokeWidth={2.3} />
                    </div>
                    <h2 className="mt-3 font-mono text-sm font-extrabold">{card.title}</h2>
                    <p className="mt-1 text-xs leading-snug opacity-90">{card.desc}</p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
