import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ReactionType, ReactionsCount } from '../types';
import { IconTooltip } from './IconTooltip';
import { Flame, Skull, GraduationCap, Smile, BadgeCheck, Heart } from 'lucide-react';

interface ReactionMeta {
  type: ReactionType;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  activeText: string;
  iconColor: string;
}

export const REACTION_CONFIG: ReactionMeta[] = [
  {
    type: 'fire',
    label: 'Fire',
    description: 'This is lit or super relatable',
    icon: Flame,
    activeText: 'text-[#F97316]',
    iconColor: 'text-[#F97316]',
  },
  {
    type: 'skull',
    label: 'Dead',
    description: 'Too funny or unbelievable',
    icon: Skull,
    activeText: 'text-[var(--text)]',
    iconColor: 'text-[var(--muted)]',
  },
  {
    type: 'cap',
    label: 'Cap',
    description: 'Friendly doubt or campus rumor',
    icon: GraduationCap,
    activeText: 'text-[#0EA5E9]',
    iconColor: 'text-[#0EA5E9]',
  },
  {
    type: 'clown',
    label: 'Vibe',
    description: 'Playful laugh or cheeky take',
    icon: Smile,
    activeText: 'text-[#F59E0B]',
    iconColor: 'text-[#F59E0B]',
  },
  {
    type: 'fax',
    label: 'Facts',
    description: 'Pure truth — endorse this take',
    icon: BadgeCheck,
    activeText: 'text-[#10B981]',
    iconColor: 'text-[#10B981]',
  },
];

interface ReactionBarProps {
  reactions: ReactionsCount;
  userReaction?: ReactionType | null;
  onToggle: (type: ReactionType) => void;
  compact?: boolean;
}

export const ReactionBar: React.FC<ReactionBarProps> = ({ reactions, userReaction, onToggle }) => {
  const [burstType, setBurstType] = useState<ReactionType | null>(null);

  const handleClick = (type: ReactionType) => {
    setBurstType(type);
    onToggle(type);
    window.setTimeout(() => {
      setBurstType((prev) => (prev === type ? null : prev));
    }, 450);
  };

  return (
    <div className="flex flex-nowrap items-center gap-2 sm:gap-3">
      {REACTION_CONFIG.map(({ type, label, description, icon: Icon, activeText, iconColor }) => {
        const isSelected = userReaction === type;
        const count = reactions[type] || 0;
        const isBursting = burstType === type;

        return (
          <IconTooltip key={type} label={label} description={description} position="top">
            <motion.button
              type="button"
              onClick={() => handleClick(type)}
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.85 }}
              aria-label={`${label} reaction (${count})`}
              aria-pressed={isSelected}
              className={`relative inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full p-1 font-mono text-[11px] transition-colors ${
                isSelected
                  ? `${activeText} font-extrabold`
                  : 'font-semibold text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <motion.span
                key={`${type}-${isSelected ? 'on' : 'off'}`}
                initial={{ scale: 0.75 }}
                animate={{ scale: isSelected ? 1.15 : 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                className="inline-flex items-center"
              >
                <Icon
                  size={15}
                  strokeWidth={isSelected ? 2.6 : 1.9}
                  className={isSelected ? activeText : iconColor}
                  aria-hidden="true"
                />
              </motion.span>
              <motion.span
                key={count}
                initial={{ y: -3, opacity: 0.4 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.16 }}
              >
                {count}
              </motion.span>

              <AnimatePresence>
                {isBursting && isSelected && (
                  <motion.span
                    aria-hidden="true"
                    initial={{ scale: 0.5, opacity: 1, y: 0 }}
                    animate={{ scale: 1.5, opacity: 0, y: -20 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.42, ease: 'easeOut' }}
                    className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 text-[var(--accent-coral)]"
                  >
                    <Heart size={11} fill="currentColor" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </IconTooltip>
        );
      })}
    </div>
  );
};
