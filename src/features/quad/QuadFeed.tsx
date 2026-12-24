import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Post, ReactionType, Poll } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { ReactionBar } from '../../components/ReactionBar';
import { StreakBadge } from '../../components/StreakBadge';
import { IconTooltip } from '../../components/IconTooltip';
import { useStreak } from '../../hooks/useStreak';
import { formatRelativeTime, formatExpiresIn, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  MessageSquare,
  Plus,
  BarChart2,
  FileText,
  Clock,
  CheckCircle2,
  Send,
} from 'lucide-react';

export const QuadFeed: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [posts, setPosts] = useState<Post[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'polls' | 'documents'>('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);

  // Create post state
  const [postContent, setPostContent] = useState('');
  const [postType, setPostType] = useState<'text' | 'poll' | 'document'>('text');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [documentName, setDocumentName] = useState('');
  const [selectedDuration, setSelectedDuration] = useState<'1h' | '24h' | '3d' | '1w'>('24h');
  const [commentInput, setCommentInput] = useState('');

  const filteredPosts = posts.filter((p) => {
    if (filterType === 'polls' && !p.poll) return false;
    if (filterType === 'documents' && p.mediaType !== 'document') return false;
    return true;
  });

  const handleToggleReaction = (postId: string, reactionType: ReactionType) => {
    playHapticSound('vote');
    recordAction();
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const current = p.userReaction;
        const nextReactions = { ...p.reactions };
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
          ...p,
          reactions: nextReactions,
          userReaction: nextUserReaction,
        };
      })
    );
  };

  const handleVotePoll = (postId: string, optionId: string) => {
    playHapticSound('vote');
    recordAction();
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.poll) return p;
        if (p.poll.userVotedOptionId) return p;

        const updatedOptions = p.poll.options.map((opt) =>
          opt.id === optionId
            ? { ...opt, votesCount: opt.votesCount + 1, hasVoted: true }
            : opt
        );

        return {
          ...p,
          poll: {
            ...p.poll,
            options: updatedOptions,
            totalVotes: p.poll.totalVotes + 1,
            userVotedOptionId: optionId,
          },
        };
      })
    );
  };

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim() && postType === 'text') return;

    playHapticSound('send');
    recordAction();

    const durationMs = {
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '3d': 3 * 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[selectedDuration];

    let pollPayload: Poll | undefined = undefined;
    if (postType === 'poll') {
      const validOpts = pollOptions.filter((o) => o.trim().length > 0);
      if (validOpts.length >= 2) {
        pollPayload = {
          id: generateId(),
          question: pollQuestion.trim() || postContent.trim(),
          options: validOpts.map((label) => ({
            id: generateId(),
            label: label.trim(),
            votesCount: 0,
          })),
          totalVotes: 0,
          userVotedOptionId: null,
        };
      }
    }

    const newPost: Post = {
      id: generateId(),
      universityId: campus.id,
      universityName: campus.name,
      authorId: profile?.id || 'anon',
      authorHandle: profile?.handle || 'CampusStudent',
      authorAvatar: profile?.avatarStyle || 'phantom_ghostling',
      contentText: postContent.trim(),
      mediaType: postType === 'poll' ? 'poll' : postType === 'document' ? 'document' : 'text',
      fileName: postType === 'document' ? documentName.trim() || 'campus_doc.pdf' : undefined,
      poll: pollPayload,
      expiresAt: new Date(Date.now() + durationMs).toISOString(),
      createdAt: new Date().toISOString(),
      reactions: { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 },
      commentsCount: 0,
    };

    setPosts([newPost, ...posts]);
    setPostContent('');
    setPollQuestion('');
    setPollOptions(['', '']);
    setDocumentName('');
    setIsCreateOpen(false);
  };

  const handleAddComment = (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;

    playHapticSound('send');
    recordAction();
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p))
    );
    setCommentInput('');
    setActiveCommentsPostId(null);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Top Controls */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-stretch justify-between gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:flex-row sm:items-center"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-blue)] text-white shadow-sm">
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-mono text-base font-extrabold text-[var(--text)]">The Quad Feed</h1>
            <p className="font-mono text-xs text-[var(--muted)]">
              Discussions, polls & documents · {campus.shortCode}
            </p>
          </div>
        </div>

        <IconTooltip label="New Quad Post" description="Start a discussion, poll, or share notes">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              playHapticSound('click');
              setIsCreateOpen(true);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-5 py-2 font-mono text-xs font-extrabold text-white shadow-md sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Post to Quad</span>
          </motion.button>
        </IconTooltip>
      </motion.div>

      {/* Streak Banner */}
      <StreakBadge variant="card" />

      {/* Animated Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter Quad posts"
        className="inline-flex items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
      >
        {([
          { id: 'all', label: 'All Posts' },
          { id: 'polls', label: 'Polls' },
          { id: 'documents', label: 'Documents' },
        ] as const).map((ft) => {
          const active = filterType === ft.id;
          return (
            <button
              key={ft.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                playHapticSound('click');
                setFilterType(ft.id);
              }}
              className={`relative min-h-[38px] rounded-xl px-4 py-1.5 font-mono text-xs font-bold transition-colors ${
                active ? 'text-white' : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="quad-filter-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[var(--accent-blue)]"
                />
              )}
              <span className="relative z-10">{ft.label}</span>
            </button>
          );
        })}
      </div>

      {/* Posts list or empty state */}
      {filteredPosts.length === 0 ? (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
          <EmptyState
            icon={<MessageSquare className="h-6 w-6 text-[var(--accent-blue)]" aria-hidden="true" />}
            title="The Quad is quiet"
            description="No posts yet on your campus feed. Broadcast the first discussion, question, poll, or study document."
            actionLabel="Start a Discussion"
            onAction={() => setIsCreateOpen(true)}
          />
        </motion.div>
      ) : (
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {filteredPosts.map((post) => (
              <motion.article
                layout
                key={post.id}
                initial={{ opacity: 0, y: 20, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                whileHover={{ y: -2 }}
                className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-md sm:p-5"
              >
                {/* Header */}
                <div className="flex items-center justify-between font-mono text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate font-bold text-[var(--text)]">@{post.authorHandle}</span>
                    <span className="text-[var(--text-subtle)]">·</span>
                    <span className="shrink-0 text-[var(--muted)]">
                      {formatRelativeTime(post.createdAt)}
                    </span>
                  </div>
                  <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-amber)]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-amber)]">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>{formatExpiresIn(post.expiresAt)}</span>
                  </div>
                </div>

                {/* Text content */}
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                  {post.contentText}
                </p>

                {/* Document attachment */}
                {post.fileName && (
                  <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3 font-mono text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--accent-emerald)]" aria-hidden="true" />
                      <span className="truncate font-bold text-[var(--text)]">{post.fileName}</span>
                    </div>
                    <span className="shrink-0 rounded-md bg-[var(--accent-emerald)] px-2 py-0.5 text-[10px] font-bold text-white">
                      DOC
                    </span>
                  </div>
                )}

                {/* Animated Poll */}
                {post.poll && (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--text)]">
                      <BarChart2 className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                      <span>{post.poll.question}</span>
                    </div>
                    <div className="space-y-1.5">
                      {post.poll.options.map((opt) => {
                        const pct =
                          post.poll!.totalVotes > 0
                            ? Math.round((opt.votesCount / post.poll!.totalVotes) * 100)
                            : 0;
                        const hasVotedThis = post.poll!.userVotedOptionId === opt.id;
                        const hasVotedAny = !!post.poll!.userVotedOptionId;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={hasVotedAny}
                            onClick={() => handleVotePoll(post.id, opt.id)}
                            className={`relative flex min-h-[44px] w-full items-center justify-between overflow-hidden rounded-xl border p-2.5 text-left font-mono text-xs transition-colors ${
                              hasVotedThis
                                ? 'border-[var(--accent-blue)] bg-[var(--surface)] font-bold text-[var(--text)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent-blue)]'
                            }`}
                          >
                            {hasVotedAny && (
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                                className="absolute inset-y-0 left-0 bg-[var(--accent-blue)]/20"
                              />
                            )}
                            <span className="relative z-10 flex items-center gap-1.5">
                              {hasVotedThis && (
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-[var(--accent-blue)]"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{opt.label}</span>
                            </span>
                            {hasVotedAny && (
                              <span className="relative z-10 font-bold text-[var(--accent-blue)]">
                                {pct}%
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-right font-mono text-[10px] text-[var(--muted)]">
                      {post.poll.totalVotes} {post.poll.totalVotes === 1 ? 'vote' : 'votes'} · One vote per student
                    </div>
                  </div>
                )}

                {/* Reactions & Replies */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <ReactionBar
                    reactions={post.reactions}
                    userReaction={post.userReaction}
                    onToggle={(type) => handleToggleReaction(post.id, type)}
                  />

                  <IconTooltip label="Comments" description="Reply to this campus thread" position="top">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      onClick={() => setActiveCommentsPostId(post.id)}
                      aria-label={`View ${post.commentsCount} comments`}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 font-mono text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent-blue)] hover:text-[var(--text)]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                      <span>{post.commentsCount}</span>
                    </motion.button>
                  </IconTooltip>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Create Post Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Post to The Quad"
        description="Share a discussion, document, or poll to your campus community."
      >
        <form onSubmit={handleCreatePost} className="space-y-4">
          <div className="flex items-center gap-2">
            {(['text', 'poll', 'document'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPostType(t)}
                className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 font-mono text-xs font-bold capitalize transition-colors ${
                  postType === t
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              {postType === 'poll' ? 'Discussion Context' : 'Post Content'}
            </label>
            <textarea
              rows={3}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder="What would you like to discuss with fellow students?"
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
              required={postType === 'text'}
            />
          </div>

          {postType === 'poll' && (
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <label className="block font-mono text-xs font-bold text-[var(--text)]">
                Poll Question
              </label>
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="e.g. Should the library open 24/7 during midterms?"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
                required
              />
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const next = [...pollOptions];
                    next[idx] = e.target.value;
                    setPollOptions(next);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
                />
              ))}
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPollOptions([...pollOptions, ''])}
                  className="font-mono text-xs font-bold text-[var(--accent-blue)] hover:underline"
                >
                  + Add option
                </button>
              )}
            </div>
          )}

          {postType === 'document' && (
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <label className="block font-mono text-xs font-bold text-[var(--text)]">
                Document File Name
              </label>
              <input
                type="text"
                value={documentName}
                onChange={(e) => setDocumentName(e.target.value)}
                placeholder="e.g. COMP310_Midterm_Study_Guide.pdf"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
                required
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Expiration Lifespan
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: '1h', label: '1 Hour' },
                { id: '24h', label: '24 Hours' },
                { id: '3d', label: '3 Days' },
                { id: '1w', label: '1 Week' },
              ].map((dur) => (
                <button
                  key={dur.id}
                  type="button"
                  onClick={() => setSelectedDuration(dur.id as '1h' | '24h' | '3d' | '1w')}
                  className={`min-h-[44px] rounded-xl border p-2 font-mono text-xs font-bold transition-colors ${
                    selectedDuration === dur.id
                      ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                  }`}
                >
                  {dur.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="min-h-[44px] rounded-xl px-4 py-2 font-mono text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-5 py-2 font-mono text-xs font-extrabold text-white"
            >
              <Send size={14} /> Publish
            </button>
          </div>
        </form>
      </Modal>

      {/* Post Comments Modal */}
      <Modal
        isOpen={!!activeCommentsPostId}
        onClose={() => setActiveCommentsPostId(null)}
        title="Post Replies"
        description="Pseudonymous campus thread."
      >
        <form
          onSubmit={(e) => activeCommentsPostId && handleAddComment(activeCommentsPostId, e)}
          className="space-y-3"
        >
          <input
            type="text"
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            placeholder="Reply to this thread..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-blue)]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={!commentInput.trim()}
              className="min-h-[44px] rounded-full bg-[var(--accent-blue)] px-5 py-2 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              Reply
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
