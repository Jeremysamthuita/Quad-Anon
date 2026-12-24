import React, { ReactNode } from 'react';
import { motion } from 'motion/react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-sm sm:p-12"
    >
      <motion.div
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] shadow-sm"
      >
        {icon}
      </motion.div>
      <h3 className="font-mono text-base font-extrabold text-[var(--text)]">{title}</h3>
      <p className="max-w-sm text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
        {description}
      </p>
      {actionLabel && onAction && (
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          onClick={onAction}
          className="mt-2 min-h-[44px] rounded-full bg-[var(--accent-coral)] px-6 py-2.5 font-mono text-xs font-extrabold text-white shadow-md"
        >
          {actionLabel}
        </motion.button>
      )}
    </motion.div>
  );
};
