import React from 'react';
import { motion } from 'motion/react';
import { Flame, Trophy } from 'lucide-react';
import { useStreak } from '../hooks/useStreak';
import { IconTooltip } from './IconTooltip';

interface StreakBadgeProps {
  variant?: 'pill' | 'card';
}

export const StreakBadge: React.FC<StreakBadgeProps> = ({ variant = 'pill' }) => {
  const { streak } = useStreak();
  const dailyGoal = 3;
  const isActive = streak.count > 0;
  const progress = Math.min(100, Math.round((streak.todayActions / dailyGoal) * 100));

  if (variant === 'pill') {
    return (
      <IconTooltip
        label={isActive ? `${streak.count}-Day Streak` : 'No Streak Yet'}
        description={
          isActive
            ? `${streak.todayActions}/${dailyGoal} actions today · Best: ${streak.best} days`
            : 'Post a whisper, story, or react to start your streak'
        }
      >
        <motion.div
          key={`${streak.count}-${streak.todayActions}`}
          initial={{ scale: 0.92 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 460, damping: 20 }}
          className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 font-mono text-xs font-extrabold transition-colors ${
            isActive
              ? 'bg-[var(--accent-amber)] text-neutral-950 shadow-sm'
              : 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
          }`}
        >
          <motion.span
            animate={isActive ? { scale: [1, 1.18, 1], rotate: [0, -6, 6, 0] } : undefined}
            transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1.5 }}
            className="inline-flex"
          >
            <Flame size={15} fill={isActive ? 'currentColor' : 'none'} aria-hidden="true" />
          </motion.span>
          <span>{streak.count}</span>
        </motion.div>
      </IconTooltip>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
    >
      <div className="flex items-center gap-3 min-w-0">
        <motion.div
          animate={isActive ? { scale: [1, 1.1, 1] } : undefined}
          transition={{ duration: 2.0, repeat: Infinity, repeatDelay: 1.2 }}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
            isActive
              ? 'bg-[var(--accent-amber)] text-neutral-950'
              : 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
          }`}
        >
          <Flame size={22} fill={isActive ? 'currentColor' : 'none'} aria-hidden="true" />
        </motion.div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-extrabold text-[var(--text)]">
              {streak.count}-Day Streak
            </span>
            {streak.best > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-amber)]">
                <Trophy size={10} aria-hidden="true" /> Best {streak.best}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {!isActive
              ? 'Inactive · Share a whisper, story, post, or reaction to light your streak'
              : streak.todayActions >= dailyGoal
                ? 'Daily campus spark unlocked!'
                : `${dailyGoal - streak.todayActions} more action${dailyGoal - streak.todayActions === 1 ? '' : 's'} to boost today`}
          </p>
        </div>
      </div>

      <div className="hidden sm:flex w-28 shrink-0 flex-col gap-1">
        <div className="flex justify-between font-mono text-[10px] font-semibold text-[var(--muted)]">
          <span>Today</span>
          <span>
            {Math.min(streak.todayActions, dailyGoal)}/{dailyGoal}
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ type: 'spring', stiffness: 200, damping: 24 }}
            className={`h-full rounded-full ${isActive ? 'bg-[var(--accent-amber)]' : 'bg-[var(--muted)]/40'}`}
          />
        </div>
      </div>
    </motion.div>
  );
};
