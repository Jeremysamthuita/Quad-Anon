import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { WhisperReel, ReactionType } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { ReactionBar } from '../../components/ReactionBar';
import { StreakBadge } from '../../components/StreakBadge';
import { IconTooltip } from '../../components/IconTooltip';
import { useStreak } from '../../hooks/useStreak';
import { useShakeGesture } from '../../hooks/useShakeGesture';
import { formatRelativeTime, formatExpiresIn, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  Film,
  Plus,
  MessageCircle,
  Clock,
  Send,
  Smartphone,
  Share2,
  Check,
} from 'lucide-react';

export const WhispersFeed: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [whispers, setWhispers] = useState<WhisperReel[]>([]);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [selectedDuration, setSelectedDuration] = useState<'snap' | '1h' | '24h' | '1w'>('24h');
  const [activeCommentsWhisperId, setActiveCommentsWhisperId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [isThrowing, setIsThrowing] = useState(false);
  const [throwToast, setThrowToast] = useState<string | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setThrowToast(msg);
    window.setTimeout(() => setThrowToast(null), 2200);
  };

  // Handle single reaction constraint per user
  const handleToggleReaction = (whisperId: string, reactionType: ReactionType) => {
    playHapticSound('vote');
    recordAction();
    setWhispers((prev) =>
      prev.map((w) => {
        if (w.id !== whisperId) return w;
        const current = w.userReaction;
        const nextReactions = { ...w.reactions };
        let nextUserReaction: ReactionType | null = null;

        if (current === reactionType) {
          nextReactions[reactionType] = Math.max(0, (nextReactions[reactionType] || 1) - 1);
          nextUserReaction = null;
        } else {
          if (current) {
            nextReactions[current] = Math.max(0, (nextReactions[current] || 1) - 1);
          }
          nextReactions[reactionType] = (nextReactions[reactionType] || 0) + 1;
          nextUserReaction = reactionType;
        }

        return {
          ...w,
          reactions: nextReactions,
          userReaction: nextUserReaction,
        };
      })
    );
  };

  const publishWhisper = (viaThrow = false) => {
    if (!caption.trim()) return;

    playHapticSound(viaThrow ? 'throw' : 'whisper');
    recordAction();

    const durationMs = {
      snap: 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[selectedDuration];

    const tags = tagInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const newWhisper: WhisperReel = {
      id: generateId(),
      universityId: campus.id,
      universityName: campus.name,
      authorId: profile?.id || 'anon',
      authorHandle: profile?.handle || 'CampusStudent',
      authorAvatar: profile?.avatarStyle || 'phantom_ghostling',
      caption: caption.trim(),
      mediaUrl:
        'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&q=80',
      mediaType: 'image',
      tags: tags.length > 0 ? tags : ['campus'],
      expiresAt: new Date(Date.now() + durationMs).toISOString(),
      createdAt: new Date().toISOString(),
      reactions: { fire: 1, skull: 0, cap: 0, clown: 0, fax: 0 },
      userReaction: 'fire',
      commentsCount: 0,
      viewsCount: 1,
    };

    const finalize = () => {
      setWhispers((prev) => [newWhisper, ...prev]);
      setCaption('');
      setTagInput('');
      setIsThrowing(false);
      setIsCreateOpen(false);
      if (viaThrow) showToast('Whisper thrown to campus!');
    };

    if (viaThrow) {
      setIsThrowing(true);
      window.setTimeout(finalize, 380);
    } else {
      finalize();
    }
  };

  const handleCreateWhisper = (e: React.FormEvent) => {
    e.preventDefault();
    publishWhisper(false);
  };

  const handleShareWhisper = async (whisper: WhisperReel) => {
    playHapticSound('whisper');
    const text = `"${whisper.caption}" — @${whisper.authorHandle} on QuadAnon`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'QuadAnon Whisper', text });
      } else {
        await navigator.clipboard.writeText(text);
      }
      setSharedId(whisper.id);
      window.setTimeout(() => setSharedId(null), 1800);
      showToast('Whisper shared!');
    } catch {
      // User dismissed native share sheet
    }
  };

  // Shake-to-throw: shares draft whisper if composer is open, otherwise shares top whisper
  const { supported: shakeSupported, permissionState, requestPermission } = useShakeGesture({
    enabled: true,
    onShake: () => {
      if (isCreateOpen && caption.trim()) {
        publishWhisper(true);
      } else if (whispers.length > 0) {
        handleShareWhisper(whispers[0]);
      }
    },
  });

  const handleAddComment = (whisperId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    playHapticSound('whisper');
    recordAction();
    setWhispers((prev) =>
      prev.map((w) =>
        w.id === whisperId ? { ...w, commentsCount: w.commentsCount + 1 } : w
      )
    );
    setCommentText('');
    setActiveCommentsWhisperId(null);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Throw Toast */}
      <AnimatePresence>
        {throwToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.92 }}
            className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full bg-[var(--accent-coral)] px-5 py-2.5 font-mono text-xs font-extrabold text-white shadow-lg"
          >
            {throwToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header bar */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-coral)] text-white shadow-sm">
            <Film className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-mono text-base font-extrabold text-[var(--text)]">
              Whispers Timeline
            </h1>
            <p className="font-mono text-xs text-[var(--muted)]">
              Short-lived drops · Shake to throw · {campus.shortCode}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {shakeSupported && permissionState === 'prompt' && (
            <IconTooltip label="Enable Shake" description="Allow motion sensor to shake-to-throw whispers">
              <button
                type="button"
                onClick={requestPermission}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 font-mono text-xs font-bold text-[var(--text)]"
              >
                <Smartphone size={14} className="text-[var(--accent-coral)]" />
                <span className="hidden sm:inline">Motion</span>
              </button>
            </IconTooltip>
          )}
          <IconTooltip label="New Whisper" description="Post a timed campus moment">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                playHapticSound('click');
                setIsCreateOpen(true);
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent-coral)] px-5 py-2 font-mono text-xs font-extrabold text-white shadow-md sm:w-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Whisper</span>
            </motion.button>
          </IconTooltip>
        </div>
      </motion.div>

      {/* Streak Banner */}
      <StreakBadge variant="card" />

      {/* Feed list or empty state */}
      {whispers.length === 0 ? (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
          <EmptyState
            icon={<Film className="h-6 w-6 text-[var(--accent-coral)]" aria-hidden="true" />}
            title="No active whispers on campus"
            description="Every whisper expires automatically after its timer. Post the first moment — or shake your phone to throw it!"
            actionLabel="Drop a Whisper"
            onAction={() => setIsCreateOpen(true)}
          />
        </motion.div>
      ) : (
        <div className="space-y-5">
          <AnimatePresence initial={false}>
            {whispers.map((whisper) => (
              <motion.article
                layout
                key={whisper.id}
                initial={{ opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                whileHover={{ y: -2 }}
                className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-md"
              >
                {/* Card Header */}
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 font-mono text-xs sm:px-5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate font-bold text-[var(--text)]">
                      @{whisper.authorHandle}
                    </span>
                    <span className="text-[var(--text-subtle)]">·</span>
                    <span className="shrink-0 text-[var(--muted)]">
                      {formatRelativeTime(whisper.createdAt)}
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-coral)]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-coral)]">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{formatExpiresIn(whisper.expiresAt)}</span>
                  </div>
                </div>

                {/* Media image */}
                <div className="relative aspect-[16/10] overflow-hidden bg-neutral-950 flex items-center justify-center">
                  <img
                    src={whisper.mediaUrl}
                    alt={whisper.caption}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                    onError={(event) => {
                      const image = event.currentTarget;
                      if (image.dataset.fallbackApplied) return;
                      image.dataset.fallbackApplied = '1';
                      image.src = '/icon.svg';
                    }}
                  />
                </div>

                {/* Content and reactions */}
                <div className="space-y-3 p-4 sm:p-5">
                  <p className="text-sm leading-relaxed text-[var(--text)]">{whisper.caption}</p>

                  {whisper.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {whisper.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-lg bg-[var(--accent-coral)]/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-coral)]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Reactions bar + Replies + Share */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    <ReactionBar
                      reactions={whisper.reactions}
                      userReaction={whisper.userReaction}
                      onToggle={(type) => handleToggleReaction(whisper.id, type)}
                    />

                    <div className="flex items-center gap-1.5">
                      <IconTooltip label="Reply" description="Add a pseudonymous comment" position="top">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9 }}
                          onClick={() => setActiveCommentsWhisperId(whisper.id)}
                          aria-label={`View ${whisper.commentsCount} replies`}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 font-mono text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent-blue)] hover:text-[var(--text)]"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                          <span>{whisper.commentsCount}</span>
                        </motion.button>
                      </IconTooltip>

                      <IconTooltip label="Throw / Share" description="Share this whisper or shake your phone" position="top">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9 }}
                          onClick={() => handleShareWhisper(whisper)}
                          aria-label="Share whisper"
                          className="inline-flex min-h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:border-[var(--accent-coral)] hover:text-[var(--accent-coral)]"
                        >
                          {sharedId === whisper.id ? (
                            <Check size={15} className="text-[var(--accent-emerald)]" />
                          ) : (
                            <Share2 size={15} />
                          )}
                        </motion.button>
                      </IconTooltip>
                    </div>
                  </div>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Create Whisper Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Drop a Campus Whisper"
        description="Share a short-lived moment. Shake your phone like throwing it to broadcast instantly!"
      >
        <form
          onSubmit={handleCreateWhisper}
          className={`space-y-4 ${isThrowing ? 'animate-throw-out' : ''}`}
        >
          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Caption
            </label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="What's happening right now on campus?"
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-coral)]"
              required
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Midterms, Courtyard, Engineering"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-coral)]"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Expiration Timer
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: 'snap', label: '1 Min' },
                { id: '1h', label: '1 Hour' },
                { id: '24h', label: '24 Hours' },
                { id: '1w', label: '1 Week' },
              ].map((dur) => (
                <button
                  key={dur.id}
                  type="button"
                  onClick={() => setSelectedDuration(dur.id as 'snap' | '1h' | '24h' | '1w')}
                  className={`min-h-[44px] rounded-xl border p-2 font-mono text-xs font-bold transition-all ${
                    selectedDuration === dur.id
                      ? 'border-[var(--accent-coral)] bg-[var(--accent-coral)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {dur.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <IconTooltip label="Shake to Throw" description="Simulates tossing your phone to send this whisper">
              <button
                type="button"
                disabled={!caption.trim()}
                onClick={() => publishWhisper(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--accent-coral)] px-3.5 py-2 font-mono text-xs font-bold text-[var(--accent-coral)] hover:bg-[var(--accent-coral)]/10 disabled:opacity-40"
              >
                <Smartphone size={14} /> Throw
              </button>
            </IconTooltip>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="min-h-[44px] rounded-xl px-4 py-2 font-mono text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!caption.trim()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-coral)] px-5 py-2 font-mono text-xs font-extrabold text-white disabled:opacity-40"
              >
                <Send size={14} /> Broadcast
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Comments Modal */}
      <Modal
        isOpen={!!activeCommentsWhisperId}
        onClose={() => setActiveCommentsWhisperId(null)}
        title="Whisper Discussion"
        description="Pseudonymous replies to this campus reel."
      >
        <form
          onSubmit={(e) => activeCommentsWhisperId && handleAddComment(activeCommentsWhisperId, e)}
          className="space-y-3"
        >
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Reply pseudonymously..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-coral)]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={!commentText.trim()}
              className="min-h-[44px] rounded-full bg-[var(--accent-coral)] px-5 py-2 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              Reply
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
