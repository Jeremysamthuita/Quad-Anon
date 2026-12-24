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
  const progress = Math.min(100, Math.round((streak.todayActions / dailyGoal) * 100));

  if (variant === 'pill') {
    return (
      <IconTooltip
        label={`${streak.count}-Day Streak`}
        description={`${streak.todayActions}/${dailyGoal} actions today · Best: ${streak.best} days`}
      >
        <motion.div
          key={streak.todayActions}
          initial={{ scale: 0.92 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 460, damping: 20 }}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-amber)] px-2.5 font-mono text-xs font-extrabold text-neutral-950 shadow-sm"
        >
          <motion.span
            animate={{ scale: [1, 1.18, 1], rotate: [0, -6, 6, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1.5 }}
            className="inline-flex"
          >
            <Flame size={15} fill="currentColor" aria-hidden="true" />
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
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ duration: 2.0, repeat: Infinity, repeatDelay: 1.2 }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-amber)] text-neutral-950"
        >
          <Flame size={22} fill="currentColor" aria-hidden="true" />
        </motion.div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-extrabold text-[var(--text)]">
              {streak.count}-Day Streak
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-amber)]">
              <Trophy size={10} aria-hidden="true" /> Best {streak.best}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {streak.todayActions >= dailyGoal
              ? 'Daily campus spark unlocked!'
              : `${dailyGoal - streak.todayActions} more whisper, post, or reaction to boost today`}
          </p>
        </div>
      </div>

      <div className="hidden sm:flex w-28 shrink-0 flex-col gap-1">
        <div className="flex justify-between font-mono text-[10px] font-semibold text-[var(--muted)]">
          <span>Today</span>
          <span>{Math.min(streak.todayActions, dailyGoal)}/{dailyGoal}</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ type: 'spring', stiffness: 200, damping: 24 }}
            className="h-full rounded-full bg-[var(--accent-amber)]"
          />
        </div>
      </div>
    </motion.div>
  );
};
