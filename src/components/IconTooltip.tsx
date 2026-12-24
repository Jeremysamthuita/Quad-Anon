import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface IconTooltipProps {
  label: string;
  description?: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
  children: React.ReactNode;
  className?: string;
}

export const IconTooltip: React.FC<IconTooltipProps> = ({
  label,
  description,
  position = 'bottom',
  children,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const posClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  }[position];

  const offset = {
    top: { y: 4 },
    bottom: { y: -4 },
    left: { x: 4 },
    right: { x: -4 },
  }[position];

  return (
    <div
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      <AnimatePresence>
        {open && (
          <motion.div
            role="tooltip"
            initial={{ opacity: 0, scale: 0.94, ...offset }}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, ...offset }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className={`pointer-events-none absolute z-50 hidden sm:block w-max max-w-[200px] rounded-xl bg-[var(--tooltip-bg)] px-2.5 py-1.5 text-left text-[var(--tooltip-text)] shadow-lg ${posClasses}`}
          >
            <div className="text-[11px] font-bold leading-tight">{label}</div>
            {description && (
              <div className="mt-0.5 text-[10px] font-normal leading-snug opacity-80">
                {description}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
