import React from 'react';
import { motion } from 'motion/react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { ThemeMode, useTheme } from '../hooks/useTheme';
import { IconTooltip } from './IconTooltip';
import { playHapticSound } from '../utils/sound';

const OPTIONS: { mode: ThemeMode; label: string; desc: string; icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { mode: 'light', label: 'Light Mode', desc: 'Crisp high-contrast daylight theme', icon: Sun },
  { mode: 'dark', label: 'Dark Mode', desc: 'Deep obsidian comfort theme', icon: Moon },
  { mode: 'system', label: 'System Mode', desc: 'Follows your device preference', icon: Monitor },
];

interface ThemeSwitcherProps {
  compact?: boolean;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ compact = false }) => {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const active = OPTIONS.find((o) => o.mode === theme) || OPTIONS[2];
    const ActiveIcon = active.icon;
    const handleCycle = () => {
      playHapticSound('click');
      const order: ThemeMode[] = ['light', 'dark', 'system'];
      setTheme(order[(order.indexOf(theme) + 1) % order.length]);
    };
    return (
      <IconTooltip label={active.label} description={`${active.desc}. Tap to switch.`}>
        <button
          type="button"
          onClick={handleCycle}
          aria-label={`Theme: ${active.label}. Click to cycle theme.`}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] transition-transform hover:border-[var(--accent-blue)] active:scale-95"
        >
          <ActiveIcon size={17} />
        </button>
      </IconTooltip>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme mode switcher"
      className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1"
    >
      {OPTIONS.map(({ mode, label, desc, icon: Icon }) => {
        const isActive = theme === mode;
        return (
          <IconTooltip key={mode} label={label} description={desc} position="bottom">
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                setTheme(mode);
              }}
              aria-label={label}
              aria-pressed={isActive}
              className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                isActive ? 'text-white' : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="active-theme-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[var(--accent-blue)]"
                />
              )}
              <Icon size={15} className="relative z-10" />
            </button>
          </IconTooltip>
        );
      })}
    </div>
  );
};
