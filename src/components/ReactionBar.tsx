import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ReactionType, ReactionsCount } from '../types';
import { IconTooltip } from './IconTooltip';
import { Flame, Skull, GraduationCap, Smile, BadgeCheck, Heart } from 'lucide-react';

interface ReactionMeta {
  type: ReactionType;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  activeBg: string;
  activeText: string;
  iconColor: string;
}

export const REACTION_CONFIG: ReactionMeta[] = [
  {
    type: 'fire',
    label: 'Fire',
    description: 'This is lit or super relatable',
    icon: Flame,
    activeBg: 'bg-[#F97316]',
    activeText: 'text-white',
    iconColor: 'text-[#F97316]',
  },
  {
    type: 'skull',
    label: 'Dead',
    description: 'Too funny or unbelievable',
    icon: Skull,
    activeBg: 'bg-[#475569]',
    activeText: 'text-white',
    iconColor: 'text-[var(--muted)]',
  },
  {
    type: 'cap',
    label: 'Cap',
    description: 'Friendly doubt or campus rumor',
    icon: GraduationCap,
    activeBg: 'bg-[#0EA5E9]',
    activeText: 'text-white',
    iconColor: 'text-[#0EA5E9]',
  },
  {
    type: 'clown',
    label: 'Vibe',
    description: 'Playful laugh or cheeky take',
    icon: Smile,
    activeBg: 'bg-[#F59E0B]',
    activeText: 'text-neutral-950',
    iconColor: 'text-[#F59E0B]',
  },
  {
    type: 'fax',
    label: 'Facts',
    description: 'Pure truth — endorse this take',
    icon: BadgeCheck,
    activeBg: 'bg-[#10B981]',
    activeText: 'text-white',
    iconColor: 'text-[#10B981]',
  },
];

interface ReactionBarProps {
  reactions: ReactionsCount;
  userReaction?: ReactionType | null;
  onToggle: (type: ReactionType) => void;
  compact?: boolean;
}

export const ReactionBar: React.FC<ReactionBarProps> = ({
  reactions,
  userReaction,
  onToggle,
  compact = false,
}) => {
  const [burstType, setBurstType] = useState<ReactionType | null>(null);

  const handleClick = (type: ReactionType) => {
    setBurstType(type);
    onToggle(type);
    window.setTimeout(() => {
      setBurstType((prev) => (prev === type ? null : prev));
    }, 450);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {REACTION_CONFIG.map(({ type, label, description, icon: Icon, activeBg, activeText, iconColor }) => {
        const isSelected = userReaction === type;
        const count = reactions[type] || 0;
        const isBursting = burstType === type;

        return (
          <IconTooltip key={type} label={label} description={description} position="top">
            <motion.button
              type="button"
              onClick={() => handleClick(type)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.88 }}
              aria-label={`${label} reaction (${count})`}
              aria-pressed={isSelected}
              className={`relative inline-flex items-center gap-1.5 rounded-xl border font-mono text-xs font-semibold transition-colors ${
                compact ? 'min-h-[38px] px-2.5 py-1' : 'min-h-[42px] px-3 py-1.5'
              } ${
                isSelected
                  ? `${activeBg} ${activeText} border-transparent shadow-sm`
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
              }`}
            >
              <motion.span
                key={`${type}-${isSelected ? 'on' : 'off'}`}
                initial={{ scale: 0.75, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                className="inline-flex items-center"
              >
                <Icon size={14} className={isSelected ? activeText : iconColor} aria-hidden="true" />
              </motion.span>
              <motion.span
                key={count}
                initial={{ y: -4, opacity: 0.4 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.18 }}
              >
                {count}
              </motion.span>

              <AnimatePresence>
                {isBursting && isSelected && (
                  <motion.span
                    aria-hidden="true"
                    initial={{ scale: 0.5, opacity: 1, y: 0 }}
                    animate={{ scale: 1.5, opacity: 0, y: -22 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.42, ease: 'easeOut' }}
                    className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 text-[var(--accent-coral)]"
                  >
                    <Heart size={12} fill="currentColor" />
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
