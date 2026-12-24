import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Post, ReactionType, Poll } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { ReactionBar } from '../../components/ReactionBar';
import { StreakBadge } from '../../components/StreakBadge';
import { IconTooltip } from '../../components/IconTooltip';
import { useStreak } from '../../hooks/useStreak';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { fetchProfilesMap, triggerExpiredCleanup } from '../../lib/profiles';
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
  Bookmark,
  Repeat2,
  Calendar,
  MapPin,
  Users,
  Hash,
  Smile,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface ExtendedPost extends Post {
  groupTag?: string;
  feeling?: string;
  hashtags: string[];
  bookmarked?: boolean;
  repostCount: number;
  quotedPost?: { handle: string; text: string };
  eventInfo?: {
    title: string;
    dateLabel: string;
    venue: string;
    goingCount: number;
    isGoing: boolean;
  };
  threadReplies: { id: string; handle: string; text: string; createdAt: string }[];
}

const GROUPS = ['Main Quad', 'Confessions', 'Study Help', 'Hostel Life', 'Tech & Clubs'];
const TRENDING_TAGS = ['Midterms', 'Confessions', 'CampusEvents', 'HostelLife', 'Career'];
const FEELINGS = ['Hyped', 'Stressed', 'Sleepy', 'Grateful', 'Confessing', 'Need Coffee'];

export const QuadFeed: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [posts, setPosts] = useState<ExtendedPost[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'polls' | 'events' | 'saved'>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
  const [inlineReply, setInlineReply] = useState('');

  // Composer state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [postContent, setPostContent] = useState('');
  const [postType, setPostType] = useState<'text' | 'poll' | 'event' | 'document'>('text');
  const [selectedGroup, setSelectedGroup] = useState(GROUPS[0]);
  const [selectedFeeling, setSelectedFeeling] = useState<string>('');
  const [quoteTarget, setQuoteTarget] = useState<{ handle: string; text: string } | null>(null);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventVenue, setEventVenue] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [selectedDuration, setSelectedDuration] = useState<'1h' | '24h' | '3d' | '1w'>('24h');

  // Load ALL active campus posts from Supabase so every QuadAnon user sees them
  const loadPosts = useCallback(async () => {
    if (!isSupabaseConfigured || !campus.id) return;
    try {
      const nowIso = new Date().toISOString();
      const { data: rows, error } = await supabase
        .from('posts')
        .select('*')
        .eq('university_id', campus.id)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error || !rows) return;

      const authorIds = rows.map((r) => r.author_id);
      const profilesMap = await fetchProfilesMap(authorIds);
      const postIds = rows.map((r) => r.id);

      const rxMap: Record<string, Record<ReactionType, number>> = {};
      const myRxMap: Record<string, ReactionType | null> = {};
      const repliesMap: Record<string, ExtendedPost['threadReplies']> = {};

      if (postIds.length > 0) {
        const [{ data: rxRows }, { data: cmtRows }] = await Promise.all([
          supabase
            .from('post_reactions')
            .select('post_id, user_id, reaction')
            .in('post_id', postIds),
          supabase
            .from('comments')
            .select('id, post_id, author_id, content, created_at')
            .in('post_id', postIds)
            .order('created_at', { ascending: true }),
        ]);

        const extraIds = (cmtRows || []).map((c) => c.author_id);
        const allProfiles = { ...profilesMap, ...(await fetchProfilesMap(extraIds)) };

        (rxRows || []).forEach((rx) => {
          if (!rxMap[rx.post_id])
            rxMap[rx.post_id] = { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 };
          rxMap[rx.post_id][rx.reaction] = (rxMap[rx.post_id][rx.reaction] || 0) + 1;
          if (profile && rx.user_id === profile.id) myRxMap[rx.post_id] = rx.reaction;
        });

        (cmtRows || []).forEach((c) => {
          if (!repliesMap[c.post_id]) repliesMap[c.post_id] = [];
          repliesMap[c.post_id].push({
            id: c.id,
            handle: allProfiles[c.author_id]?.handle || 'Student',
            text: c.content,
            createdAt: c.created_at,
          });
        });
      }

      const mapped: ExtendedPost[] = rows.map((r) => {
        const hashtags = Array.from(
          new Set((r.content_text.match(/#([a-zA-Z0-9_]+)/g) || []).map((t) => t.replace(/^#/, '')))
        );
        return {
          id: r.id,
          universityId: r.university_id,
          universityName: campus.name,
          authorId: r.author_id,
          authorHandle: profilesMap[r.author_id]?.handle || 'CampusStudent',
          authorAvatar: profilesMap[r.author_id]?.avatarStyle || 'phantom_ghostling',
          contentText: r.content_text,
          mediaType: r.media_type,
          mediaUrl: r.media_url || undefined,
          fileName: r.file_name || undefined,
          expiresAt: r.expires_at,
          createdAt: r.created_at,
          reactions: rxMap[r.id] || { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 },
          userReaction: myRxMap[r.id] ?? null,
          commentsCount: (repliesMap[r.id] || []).length || r.comments_count || 0,
          hashtags,
          repostCount: 0,
          bookmarked: false,
          threadReplies: repliesMap[r.id] || [],
        };
      });

      setPosts(mapped);
    } catch {
      // keep current state
    }
  }, [campus.id, campus.name, profile]);

  useEffect(() => {
    void triggerExpiredCleanup();
    void loadPosts();

    const pruneInterval = window.setInterval(() => {
      const now = Date.now();
      setPosts((prev) => prev.filter((p) => new Date(p.expiresAt).getTime() > now));
      void triggerExpiredCleanup();
    }, 30000);

    if (!isSupabaseConfigured) {
      return () => window.clearInterval(pruneInterval);
    }

    const channel = supabase
      .channel(`quadanon:posts:${campus.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'posts', filter: `university_id=eq.${campus.id}` },
        () => void loadPosts()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'post_reactions' },
        () => void loadPosts()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comments' },
        () => void loadPosts()
      )
      .on('broadcast', { event: 'refresh' }, () => void loadPosts())
      .subscribe();

    return () => {
      window.clearInterval(pruneInterval);
      void supabase.removeChannel(channel);
    };
  }, [campus.id, loadPosts]);

  const filteredPosts = posts.filter((p) => {
    if (filterType === 'polls' && !p.poll) return false;
    if (filterType === 'events' && !p.eventInfo) return false;
    if (filterType === 'saved' && !p.bookmarked) return false;
    if (activeTag && !p.hashtags.some((t) => t.toLowerCase() === activeTag.toLowerCase()))
      return false;
    return true;
  });

  const handleToggleReaction = async (postId: string, reactionType: ReactionType) => {
    playHapticSound('vote');
    recordAction();
    let prevReaction: ReactionType | null = null;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        prevReaction = p.userReaction ?? null;
        const nextReactions = { ...p.reactions };
        let nextUserReaction: ReactionType | null = null;
        if (prevReaction === reactionType) {
          nextReactions[reactionType] = Math.max(0, (nextReactions[reactionType] || 1) - 1);
        } else {
          if (prevReaction)
            nextReactions[prevReaction] = Math.max(0, (nextReactions[prevReaction] || 1) - 1);
          nextReactions[reactionType] = (nextReactions[reactionType] || 0) + 1;
          nextUserReaction = reactionType;
        }
        return { ...p, reactions: nextReactions, userReaction: nextUserReaction };
      })
    );

    if (isSupabaseConfigured && profile) {
      try {
        await supabase
          .from('post_reactions')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', profile.id);
        if (prevReaction !== reactionType) {
          await supabase.from('post_reactions').insert({
            post_id: postId,
            user_id: profile.id,
            reaction: reactionType,
          });
        }
      } catch {
        // optimistic UI stays intact
      }
    }
  };

  const handleVotePoll = (postId: string, optionId: string) => {
    playHapticSound('vote');
    recordAction();
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.poll || p.poll.userVotedOptionId) return p;
        return {
          ...p,
          poll: {
            ...p.poll,
            options: p.poll.options.map((opt) =>
              opt.id === optionId ? { ...opt, votesCount: opt.votesCount + 1, hasVoted: true } : opt
            ),
            totalVotes: p.poll.totalVotes + 1,
            userVotedOptionId: optionId,
          },
        };
      })
    );
  };

  const handleToggleBookmark = (postId: string) => {
    playHapticSound('click');
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, bookmarked: !p.bookmarked } : p))
    );
  };

  const handleToggleRsvp = (postId: string) => {
    playHapticSound('vote');
    recordAction();
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.eventInfo) return p;
        const going = !p.eventInfo.isGoing;
        return {
          ...p,
          eventInfo: {
            ...p.eventInfo,
            isGoing: going,
            goingCount: Math.max(0, p.eventInfo.goingCount + (going ? 1 : -1)),
          },
        };
      })
    );
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim() && postType === 'text' && !quoteTarget) return;

    playHapticSound('send');
    recordAction();

    const durationMs = {
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '3d': 3 * 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[selectedDuration];

    const expiresAt = new Date(Date.now() + durationMs).toISOString();
    const extractedTags = Array.from(
      new Set((postContent.match(/#([a-zA-Z0-9_]+)/g) || []).map((t) => t.replace(/^#/, '')))
    );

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

    let createdId = generateId();
    if (isSupabaseConfigured && profile) {
      const { data: inserted } = await supabase
        .from('posts')
        .insert({
          university_id: campus.id,
          author_id: profile.id,
          content_text: postContent.trim() || eventTitle.trim() || pollQuestion.trim(),
          media_type: postType === 'poll' ? 'poll' : postType === 'document' ? 'document' : 'text',
          file_name: postType === 'document' ? documentName.trim() || 'campus_doc.pdf' : null,
          expires_at: expiresAt,
        })
        .select('id')
        .maybeSingle();
      if (inserted?.id) createdId = inserted.id;
      void supabase.channel(`quadanon:posts:${campus.id}`).send({
        type: 'broadcast',
        event: 'refresh',
        payload: {},
      });
    }

    // Default clean unmarked state: 0 reactions, Event RSVP unmarked until clicked
    const newPost: ExtendedPost = {
      id: createdId,
      universityId: campus.id,
      universityName: campus.name,
      authorId: profile?.id || 'anon',
      authorHandle: profile?.handle || 'CampusStudent',
      authorAvatar: profile?.avatarStyle || 'phantom_ghostling',
      contentText: postContent.trim(),
      mediaType: postType === 'poll' ? 'poll' : postType === 'document' ? 'document' : 'text',
      fileName: postType === 'document' ? documentName.trim() || 'campus_doc.pdf' : undefined,
      poll: pollPayload,
      expiresAt,
      createdAt: new Date().toISOString(),
      reactions: { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 },
      userReaction: null,
      commentsCount: 0,
      groupTag: selectedGroup,
      feeling: selectedFeeling || undefined,
      hashtags: extractedTags,
      quotedPost: quoteTarget || undefined,
      repostCount: 0,
      bookmarked: false,
      eventInfo:
        postType === 'event'
          ? {
              title: eventTitle.trim() || 'Campus Meetup',
              dateLabel: eventDate.trim() || 'This Weekend',
              venue: eventVenue.trim() || 'Student Union',
              goingCount: 0,
              isGoing: false,
            }
          : undefined,
      threadReplies: [],
    };

    setPosts((prev) => [newPost, ...prev.filter((p) => p.id !== newPost.id)]);
    setPostContent('');
    setPollQuestion('');
    setPollOptions(['', '']);
    setEventTitle('');
    setEventDate('');
    setEventVenue('');
    setDocumentName('');
    setSelectedFeeling('');
    setQuoteTarget(null);
    setIsCreateOpen(false);
  };

  const handleAddInlineReply = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineReply.trim()) return;
    const text = inlineReply.trim();
    playHapticSound('send');
    recordAction();

    if (isSupabaseConfigured && profile) {
      await supabase.from('comments').insert({
        post_id: postId,
        author_id: profile.id,
        content: text,
      });
    }

    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              commentsCount: p.commentsCount + 1,
              threadReplies: [
                ...p.threadReplies,
                {
                  id: generateId(),
                  handle: profile?.handle || 'CampusStudent',
                  text,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : p
      )
    );
    setInlineReply('');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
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
            <h1 className="font-mono text-base font-extrabold text-[var(--text)]">The Quad</h1>
            <p className="font-mono text-[11px] text-[var(--muted)]">
              Live for all {campus.shortCode} users · Auto-expires
            </p>
          </div>
        </div>

        <IconTooltip label="New Quad Post" description="Share a take, poll, event, or quote">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              playHapticSound('click');
              setQuoteTarget(null);
              setIsCreateOpen(true);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-5 py-2 font-mono text-xs font-extrabold text-white shadow-md sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Post to Quad</span>
          </motion.button>
        </IconTooltip>
      </motion.div>

      <StreakBadge variant="card" />

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold uppercase text-[var(--muted)]">
          <Hash size={12} className="text-[var(--accent-blue)]" /> Trending:
        </span>
        {TRENDING_TAGS.map((tag) => {
          const active = activeTag === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => {
                playHapticSound('click');
                setActiveTag(active ? null : tag);
              }}
              className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[11px] font-bold transition-colors ${
                active
                  ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              #{tag}
            </button>
          );
        })}
      </div>

      <div
        role="tablist"
        className="flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
      >
        {[
          { id: 'all', label: 'All' },
          { id: 'polls', label: 'Polls' },
          { id: 'events', label: 'Events' },
          { id: 'saved', label: 'Saved' },
        ].map((ft) => {
          const active = filterType === ft.id;
          return (
            <button
              key={ft.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                playHapticSound('click');
                setFilterType(ft.id as 'all' | 'polls' | 'events' | 'saved');
              }}
              className={`relative min-h-[38px] shrink-0 rounded-xl px-4 py-1.5 font-mono text-xs font-bold ${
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

      {filteredPosts.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6 text-[var(--accent-blue)]" aria-hidden="true" />}
          title={filterType === 'saved' ? 'No saved posts yet' : 'The Quad is quiet'}
          description="Every post shared here is visible to all QuadAnon users and auto-deletes when expired."
          actionLabel="Post to Quad"
          onAction={() => setIsCreateOpen(true)}
        />
      ) : (
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {filteredPosts.map((post) => {
              const isExpanded = expandedThreadId === post.id;
              return (
                <motion.article
                  layout
                  key={post.id}
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -14, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-md sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="truncate font-extrabold text-[var(--text)]">
                        @{post.authorHandle}
                      </span>
                      {post.groupTag && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-blue)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-blue)]">
                          <Users size={10} /> {post.groupTag}
                        </span>
                      )}
                      {post.feeling && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-amber)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-amber)]">
                          <Smile size={10} /> Feeling {post.feeling}
                        </span>
                      )}
                      <span className="text-[var(--muted)]">
                        · {formatRelativeTime(post.createdAt)}
                      </span>
                    </div>
                    <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--muted)]">
                      <Clock className="h-3 w-3 text-[var(--accent-amber)]" />
                      <span>{formatExpiresIn(post.expiresAt)}</span>
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                    {post.contentText}
                  </p>

                  {post.quotedPost && (
                    <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-3 text-xs">
                      <div className="font-mono text-[10px] font-bold text-[var(--accent-blue)]">
                        Quoted @{post.quotedPost.handle}
                      </div>
                      <p className="mt-1 text-[var(--text)] opacity-90">{post.quotedPost.text}</p>
                    </div>
                  )}

                  {post.eventInfo && (
                    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--accent-emerald)]/40 bg-[var(--surface-2)] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="font-mono text-xs font-extrabold text-[var(--text)]">
                          {post.eventInfo.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={12} className="text-[var(--accent-emerald)]" />{' '}
                            {post.eventInfo.dateLabel}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} className="text-[var(--accent-coral)]" />{' '}
                            {post.eventInfo.venue}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleRsvp(post.id)}
                        className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 font-mono text-xs font-extrabold ${
                          post.eventInfo.isGoing
                            ? 'bg-[var(--accent-emerald)] text-white'
                            : 'border border-[var(--accent-emerald)] text-[var(--accent-emerald)]'
                        }`}
                      >
                        <CheckCircle2 size={14} /> {post.eventInfo.isGoing ? 'Going' : 'RSVP'} ·{' '}
                        {post.eventInfo.goingCount}
                      </button>
                    </div>
                  )}

                  {post.fileName && (
                    <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3 font-mono text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[var(--accent-emerald)]" />
                        <span className="truncate font-bold text-[var(--text)]">
                          {post.fileName}
                        </span>
                      </div>
                      <span className="rounded-md bg-[var(--accent-emerald)] px-2 py-0.5 text-[10px] font-bold text-white">
                        DOC
                      </span>
                    </div>
                  )}

                  {post.poll && (
                    <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--text)]">
                        <BarChart2 className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                        <span>{post.poll.question}</span>
                      </div>
                      <div className="space-y-1.5">
                        {post.poll.options.map((opt) => {
                          const pct =
                            post.poll!.totalVotes > 0
                              ? Math.round((opt.votesCount / post.poll!.totalVotes) * 100)
                              : 0;
                          const votedThis = post.poll!.userVotedOptionId === opt.id;
                          const votedAny = !!post.poll!.userVotedOptionId;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={votedAny}
                              onClick={() => handleVotePoll(post.id, opt.id)}
                              className="relative flex min-h-[42px] w-full items-center justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-left font-mono text-xs"
                            >
                              {votedAny && (
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${pct}%` }}
                                  className="absolute inset-y-0 left-0 bg-[var(--accent-blue)]/20"
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-1.5 text-[var(--text)]">
                                {votedThis && (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                                )}
                                {opt.label}
                              </span>
                              {votedAny && (
                                <span className="relative z-10 font-bold text-[var(--accent-blue)]">
                                  {pct}%
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto border-t border-[var(--border)] pt-2">
                    <ReactionBar
                      reactions={post.reactions}
                      userReaction={post.userReaction}
                      onToggle={(type) => void handleToggleReaction(post.id, type)}
                      compact
                    />
                    <div className="flex shrink-0 items-center gap-2">
                      <IconTooltip
                        label="Thread"
                        description="Expand or add replies"
                        position="top"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedThreadId(isExpanded ? null : post.id)}
                          className="inline-flex shrink-0 items-center gap-1 p-1 font-mono text-[11px] font-semibold text-[var(--muted)] transition-colors hover:text-[var(--text)]"
                        >
                          <MessageSquare size={15} className="text-[var(--accent-blue)]" />
                          <span>{post.commentsCount}</span>
                          {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                        </button>
                      </IconTooltip>
                      <IconTooltip
                        label="Quote Repost"
                        description="Quote this take"
                        position="top"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQuoteTarget({ handle: post.authorHandle, text: post.contentText });
                            setPostType('text');
                            setIsCreateOpen(true);
                          }}
                          className="inline-flex shrink-0 items-center justify-center p-1 text-[var(--muted)] transition-colors hover:text-[var(--text)]"
                        >
                          <Repeat2 size={15} />
                        </button>
                      </IconTooltip>
                      <IconTooltip
                        label={post.bookmarked ? 'Saved' : 'Save'}
                        description="Bookmark post"
                        position="top"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleBookmark(post.id)}
                          className={`inline-flex shrink-0 items-center justify-center p-1 transition-colors ${
                            post.bookmarked
                              ? 'text-[var(--accent-amber)]'
                              : 'text-[var(--muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          <Bookmark size={15} fill={post.bookmarked ? 'currentColor' : 'none'} />
                        </button>
                      </IconTooltip>
                    </div>
                  </div>

                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="space-y-2 overflow-hidden border-t border-[var(--border)] pt-3"
                      >
                        {post.threadReplies.map((reply) => (
                          <div
                            key={reply.id}
                            className="ml-3 border-l-2 border-[var(--accent-blue)] py-1 pl-3 text-xs"
                          >
                            <div className="font-mono text-[10px] font-bold text-[var(--muted)]">
                              @{reply.handle} · {formatRelativeTime(reply.createdAt)}
                            </div>
                            <p className="mt-0.5 text-[var(--text)]">{reply.text}</p>
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => void handleAddInlineReply(post.id, e)}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            value={inlineReply}
                            onChange={(e) => setInlineReply(e.target.value)}
                            placeholder="Add to this thread..."
                            className="min-h-[40px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!inlineReply.trim()}
                            className="min-h-[40px] rounded-full bg-[var(--accent-blue)] px-4 font-mono text-xs font-extrabold text-white disabled:opacity-40"
                          >
                            Reply
                          </button>
                        </form>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setQuoteTarget(null);
        }}
        title={quoteTarget ? 'Quote Repost' : 'Post to The Quad'}
        description="Shared live with all QuadAnon users."
      >
        <form onSubmit={(e) => void handleCreatePost(e)} className="space-y-4">
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
            {(['text', 'poll', 'event', 'document'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPostType(t)}
                className={`min-h-[38px] rounded-xl font-mono text-xs font-bold capitalize ${
                  postType === t ? 'bg-[var(--accent-blue)] text-white' : 'text-[var(--muted)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)]"
            >
              {GROUPS.map((g) => (
                <option key={g} value={g}>
                  Group: {g}
                </option>
              ))}
            </select>
            <select
              value={selectedFeeling}
              onChange={(e) => setSelectedFeeling(e.target.value)}
              className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)]"
            >
              <option value="">No mood tag</option>
              {FEELINGS.map((f) => (
                <option key={f} value={f}>
                  Feeling: {f}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={3}
            maxLength={280}
            value={postContent}
            onChange={(e) => setPostContent(e.target.value)}
            placeholder="Share a thought, add #hashtags..."
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none"
            required={postType === 'text' && !quoteTarget}
          />

          {postType === 'event' && (
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event title"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--text)]"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="Date & Time"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)]"
                />
                <input
                  type="text"
                  value={eventVenue}
                  onChange={(e) => setEventVenue(e.target.value)}
                  placeholder="Venue"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)]"
                />
              </div>
            </div>
          )}

          {postType === 'poll' && (
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Poll question"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-xs text-[var(--text)]"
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
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)]"
                />
              ))}
            </div>
          )}

          {postType === 'document' && (
            <input
              type="text"
              value={documentName}
              onChange={(e) => setDocumentName(e.target.value)}
              placeholder="Document name (e.g. COMP310_Notes.pdf)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)]"
              required
            />
          )}

          <div className="grid grid-cols-4 gap-2">
            {(['1h', '24h', '3d', '1w'] as const).map((dur) => (
              <button
                key={dur}
                type="button"
                onClick={() => setSelectedDuration(dur)}
                className={`min-h-[38px] rounded-xl border font-mono text-xs font-bold ${
                  selectedDuration === dur
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                }`}
              >
                {dur}
              </button>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="min-h-[44px] rounded-xl px-4 font-mono text-xs text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-5 font-mono text-xs font-extrabold text-white"
            >
              <Send size={14} /> Publish Live
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
