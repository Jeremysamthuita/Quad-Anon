import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CampusIssue, IssueCategory } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { DEFAULT_UNIVERSITIES, fetchUniversities } from '../../data/universities';
import { loadArchivedRadarSignals } from '../../lib/radarArchive';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { triggerExpiredCleanup } from '../../lib/profiles';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { formatRelativeTime, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  Radio,
  Plus,
  ThumbsUp,
  Info,
  AlertTriangle,
  Lightbulb,
  Heart,
  Star,
  Calendar,
  Sparkles,
  RefreshCw,
} from 'lucide-react';

const CATEGORIES: IssueCategory[] = [
  'Facilities',
  'Academics',
  'Finance',
  'Security',
  'Administration',
];

type RadarPulseCategory = 'complaint' | 'suggestion' | 'compliment' | 'rating';
type TimeWindow = 'weekly' | 'monthly';

interface RadarPulseItem {
  id: string;
  category: RadarPulseCategory;
  topic: string;
  summary: string;
  campusName: string;
  matchedKeywords: string[];
  createdAt: string;
  expiresAt?: string;
}

const KEYWORD_RULES: Record<RadarPulseCategory, RegExp[]> = {
  complaint: [
    /\b(broken|bad|worst|hate|slow|dirty|leak|leaking|wifi|wi-fi|water|power|blackout|outage|delay|delayed|noisy|noise|expensive|unfair|issue|problem|missing|fail|failed|stuck|stress|rude|strike|fees?|queue|crowded|cold|hot|smell|unacceptable|fix|complaint|complain)\b/i,
  ],
  suggestion: [
    /\b(suggest|suggestion|should|could|wish|please add|recommend|idea|improve|maybe|need to|let's|how about|better if|request|propose|upgrade|consider|would be nice|add a|extend)\b/i,
  ],
  compliment: [
    /\b(love|amazing|awesome|great|shoutout|shout out|thank|thanks|appreciate|best|proud|nice|helpful|kind|fire|goat|slay|clean|fixed|impressive|brilliant|well done|congrats|respect|good job)\b/i,
  ],
  rating: [
    /\b(\d+(\.\d+)?\s*\/\s*(5|10)|stars?|rate|rating|review|score|out of (5|10)|mid|solid|peak|10\/10|5\/5|0\/10|1\/10)\b/i,
  ],
};

const TOPIC_RULES: Array<{ topic: string; regex: RegExp }> = [
  { topic: 'Wi-Fi & Network', regex: /\b(wifi|wi-fi|internet|network|data|signal|router)\b/i },
  {
    topic: 'Water & Sanitation',
    regex: /\b(water|leak|leaking|toilet|shower|washroom|drain|smell|dirty|clean)\b/i,
  },
  {
    topic: 'Power & Lighting',
    regex: /\b(power|blackout|electricity|outage|lights?|dark|generator)\b/i,
  },
  {
    topic: 'Academics & Exams',
    regex: /\b(exam|cat|class|lecture|lecturer|marks|grade|notes|library|assignment|study|unit)\b/i,
  },
  {
    topic: 'Hostels & Housing',
    regex: /\b(hostel|room|dorm|bed|noise|noisy|water|rent|security)\b/i,
  },
  {
    topic: 'Finance & Fees',
    regex: /\b(fees?|helb|money|expensive|refund|portal|finance|bursar|payment|charge)\b/i,
  },
  {
    topic: 'Catering & Food',
    regex: /\b(food|mess|canteen|cafeteria|lunch|dinner|breakfast|queue|coffee|snack)\b/i,
  },
  {
    topic: 'Security & Safety',
    regex: /\b(security|guard|safe|safety|theft|stolen|gate|harass|unsafe)\b/i,
  },
  {
    topic: 'Admin & Services',
    regex: /\b(admin|office|staff|rude|delay|delayed|registrar|id card|system|strike|portal)\b/i,
  },
];

function stripInternalMarkers(raw: string): string {
  return raw
    .replace(/\n\[\[RX:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[REPLY:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[QUAD_META:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[SONG:[\s\S]*?\]\]/g, '')
    .replace(/^\[PACKET\]\s*/i, '')
    .trim();
}

function detectTopic(text: string): string {
  for (const rule of TOPIC_RULES) {
    if (rule.regex.test(text)) return rule.topic;
  }
  return 'General Campus';
}

function distillPhrase(rawText: string): string {
  let s = rawText
    .replace(/@[\w.]+/g, '')
    .replace(/\b[\w.-]+@[\w.-]+\.\w+\b/g, '')
    .replace(/\b\+?\d[\d\s-]{7,}\b/g, '')
    .replace(/[!?.,;:"'()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  s = s
    .replace(
      /^(i hate how|i hate that|i hate when|i hate|it is annoying that|it's annoying that|its annoying that|i am tired of|i'm tired of|im tired of|why are|why is|why do|can we talk about|the fact that|honestly|literally|seriously|please fix|we need to fix|love how|i love how|i love that|i love|great that|amazing that|shout out to|shoutout to|i suggest|suggest that|we should|they should)\s+/i,
      ''
    )
    .replace(
      /\b(always|really|literally|honestly|seriously|actually|very|super|so|just|totally|forever)\b/g,
      ' '
    )
    .replace(/\b(are|is|were|was)\s+(?=[a-z]+ing\b)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const words = s.split(' ').filter(Boolean);
  if (words.length > 10) {
    return words.slice(0, 10).join(' ');
  }
  return s;
}

function summarizeSignal(
  category: RadarPulseCategory,
  cleanText: string,
  topic: string,
  campusShortCode: string
): string {
  const distilled = distillPhrase(cleanText);
  const core = distilled.length >= 3 ? distilled : topic.toLowerCase();
  const uni = campusShortCode.toLowerCase();
  switch (category) {
    case 'complaint':
      return `Complaint about ${core}. From ${uni}.`;
    case 'suggestion':
      return `Suggestion about ${core}. From ${uni}.`;
    case 'compliment':
      return `Compliment about ${core}. From ${uni}.`;
    case 'rating':
      return `Rating about ${core}. From ${uni}.`;
  }
}

function classifyContent(text: string): { category: RadarPulseCategory; matches: string[] } | null {
  const clean = text.trim();
  if (!clean) return null;

  let bestCategory: RadarPulseCategory | null = null;
  let bestMatches: string[] = [];

  (Object.keys(KEYWORD_RULES) as RadarPulseCategory[]).forEach((cat) => {
    const matched: string[] = [];
    KEYWORD_RULES[cat].forEach((regex) => {
      const m = clean.match(new RegExp(regex.source, 'gi'));
      if (m) {
        m.forEach((word) => {
          const lower = word.toLowerCase();
          if (!matched.includes(lower)) matched.push(lower);
        });
      }
    });
    if (matched.length > bestMatches.length) {
      bestMatches = matched;
      bestCategory = cat;
    }
  });

  if (!bestCategory || bestMatches.length === 0) return null;
  return { category: bestCategory, matches: bestMatches.slice(0, 4) };
}

const PULSE_META: Record<
  RadarPulseCategory,
  {
    label: string;
    color: string;
    bg: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }
> = {
  complaint: {
    label: 'Complaints',
    color: 'text-[var(--accent-crimson)]',
    bg: 'bg-[var(--accent-crimson)]',
    icon: AlertTriangle,
  },
  suggestion: {
    label: 'Suggestions',
    color: 'text-[var(--accent-blue)]',
    bg: 'bg-[var(--accent-blue)]',
    icon: Lightbulb,
  },
  compliment: {
    label: 'Compliments',
    color: 'text-[var(--accent-emerald)]',
    bg: 'bg-[var(--accent-emerald)]',
    icon: Heart,
  },
  rating: {
    label: 'Ratings',
    color: 'text-[var(--accent-amber)]',
    bg: 'bg-[var(--accent-amber)]',
    icon: Star,
  },
};

export const RadarDashboard: React.FC = () => {
  const { profile, campus } = useAuth();
  const [activeTab, setActiveTab] = useState<'pulse' | 'issues'>('pulse');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('weekly');
  const [pulseFilter, setPulseFilter] = useState<'all' | RadarPulseCategory>('all');
  const [pulseItems, setPulseItems] = useState<RadarPulseItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Manual Campus Issue Tracker (Supabase `issues` table)
  const [issues, setIssues] = useState<CampusIssue[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory>('Facilities');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadRadarData = useCallback(async () => {
    if (!isSupabaseConfigured || !profile) return;
    setIsLoading(true);
    try {
      const nowIso = new Date().toISOString();
      const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const [
        whispersRes,
        postsRes,
        messagesRes,
        convsRes,
        issuesRes,
        upvotesRes,
        liveUniversities,
      ] = await Promise.all([
        supabase
          .from('whispers')
          .select('id, university_id, author_id, caption, created_at, expires_at')
          .gt('expires_at', nowIso)
          .gte('created_at', thirtyDaysAgoIso)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('posts')
          .select('id, university_id, author_id, content_text, created_at, expires_at')
          .gt('expires_at', nowIso)
          .gte('created_at', thirtyDaysAgoIso)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('messages')
          .select('id, conversation_id, sender_id, content, created_at, expires_at')
          .gt('expires_at', nowIso)
          .gte('created_at', thirtyDaysAgoIso)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase.from('conversations').select('id, university_id').limit(200),
        supabase
          .from('issues')
          .select(
            'id, university_id, author_id, title, description, category, status, status_note, upvotes_count, comments_count, created_at'
          )
          .eq('is_hidden', false)
          .gte('created_at', thirtyDaysAgoIso)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase.from('issue_upvotes').select('issue_id').eq('user_id', profile.id),
        fetchUniversities(),
      ]);

      const allUniversities = [...(liveUniversities || [])];
      DEFAULT_UNIVERSITIES.forEach((def) => {
        if (!allUniversities.some((u) => u.id === def.id)) {
          allUniversities.push(def);
        }
      });

      // Look up each account's university_id strictly internally — never store or show user IDs
      const accountIds = Array.from(
        new Set(
          [
            ...(whispersRes.data || []).map((w) => w.author_id),
            ...(postsRes.data || []).map((p) => p.author_id),
            ...(messagesRes.data || []).map((m) => m.sender_id),
          ].filter((id): id is string => Boolean(id))
        )
      );
      const userCampusMap = new Map<string, string>();
      if (accountIds.length > 0) {
        const { data: profileRows } = await supabase
          .from('profiles')
          .select('id, university_id')
          .in('id', accountIds);
        (profileRows || []).forEach((pr) => {
          if (pr.id && pr.university_id) {
            userCampusMap.set(pr.id, pr.university_id);
          }
        });
      }

      const convCampusMap = new Map<string, string>();
      (convsRes.data || []).forEach((c) => {
        if (c.id && c.university_id) {
          convCampusMap.set(c.id, c.university_id);
        }
      });

      const resolveCampusInfo = (universityId?: string | null) => {
        const found = universityId ? allUniversities.find((u) => u.id === universityId) : undefined;
        return {
          name: found ? found.name : campus.name,
          shortCode: found ? found.shortCode : campus.shortCode || campus.name,
        };
      };

      const detected: RadarPulseItem[] = [];
      const pushSignal = (
        rawId: string,
        rawText: string,
        accountUniversityId: string | null | undefined,
        fallbackUniversityId: string | null | undefined,
        createdAt: string,
        expiresAt?: string
      ) => {
        const cleanText = stripInternalMarkers(rawText);
        if (!cleanText || cleanText.startsWith('[EXAM_COUNTDOWN]')) return;
        const hit = classifyContent(cleanText);
        if (!hit) return;
        const resolved = resolveCampusInfo(
          accountUniversityId || fallbackUniversityId || campus.id
        );
        const topic = detectTopic(cleanText);
        detected.push({
          id: rawId,
          category: hit.category,
          topic,
          summary: summarizeSignal(hit.category, cleanText, topic, resolved.shortCode),
          campusName: resolved.shortCode,
          matchedKeywords: hit.matches,
          createdAt,
          expiresAt,
        });
      };

      (whispersRes.data || []).forEach((w) => {
        pushSignal(
          `sig-1-${w.id}`,
          w.caption || '',
          w.author_id ? userCampusMap.get(w.author_id) : null,
          w.university_id,
          w.created_at,
          w.expires_at
        );
      });

      (postsRes.data || []).forEach((p) => {
        pushSignal(
          `sig-2-${p.id}`,
          p.content_text || '',
          p.author_id ? userCampusMap.get(p.author_id) : null,
          p.university_id,
          p.created_at,
          p.expires_at
        );
      });

      // Track signals from private chats anonymously — never expose sender or source
      (messagesRes.data || []).forEach((m) => {
        const accountUni = m.sender_id ? userCampusMap.get(m.sender_id) : null;
        const convCampusId = convCampusMap.get(m.conversation_id) || campus.id;
        pushSignal(
          `sig-3-${m.id}`,
          m.content || '',
          accountUni,
          convCampusId,
          m.created_at,
          m.expires_at
        );
      });

      // Merge unexpired anonymized weekly/monthly summaries from deleted accounts
      const existingIds = new Set(detected.map((d) => d.id));
      loadArchivedRadarSignals().forEach((arch) => {
        if (!existingIds.has(arch.id)) {
          detected.push(arch);
        }
      });

      detected.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setPulseItems(detected);

      const upvotedSet = new Set((upvotesRes.data || []).map((u) => u.issue_id));
      if (issuesRes.data) {
        setIssues(
          issuesRes.data.map((row) => ({
            id: row.id,
            universityId: row.university_id,
            universityName: resolveCampusInfo(row.university_id).name,
            authorId: row.author_id,
            authorHandle: 'CampusStudent',
            title: row.title,
            description: row.description,
            category: row.category,
            status: row.status,
            statusNote: row.status_note || undefined,
            upvotesCount: row.upvotes_count || 0,
            commentsCount: row.comments_count || 0,
            hasUpvoted: upvotedSet.has(row.id),
            createdAt: row.created_at,
          }))
        );
      }
    } catch {
      // keep existing UI state gracefully
    } finally {
      setIsLoading(false);
    }
  }, [campus.id, campus.name, profile]);

  useEffect(() => {
    void loadRadarData();
    void triggerExpiredCleanup();
    if (!isSupabaseConfigured || !profile) return;

    const channel = supabase
      .channel(`radar-live-${campus.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whispers' },
        () => void loadRadarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'posts' },
        () => void loadRadarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => void loadRadarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'issues' },
        () => void loadRadarData()
      )
      .subscribe();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadRadarData();
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [campus.id, loadRadarData, profile]);

  // Filter pulse items strictly to Weekly (7d) or Monthly (30d) window
  const windowedPulse = useMemo(() => {
    const days = timeWindow === 'weekly' ? 7 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const now = Date.now();
    return pulseItems.filter((item) => {
      const created = new Date(item.createdAt).getTime();
      const notExpired = !item.expiresAt || new Date(item.expiresAt).getTime() > now;
      return created >= cutoff && notExpired;
    });
  }, [pulseItems, timeWindow]);

  const pulseCounts = useMemo(() => {
    const counts: Record<RadarPulseCategory, number> = {
      complaint: 0,
      suggestion: 0,
      compliment: 0,
      rating: 0,
    };
    windowedPulse.forEach((item) => {
      counts[item.category] += 1;
    });
    return counts;
  }, [windowedPulse]);

  const displayedPulse = useMemo(() => {
    if (pulseFilter === 'all') return windowedPulse;
    return windowedPulse.filter((item) => item.category === pulseFilter);
  }, [windowedPulse, pulseFilter]);

  const filteredIssues = issues.filter((iss) => {
    if (selectedCategory !== 'all' && iss.category !== selectedCategory) return false;
    return true;
  });

  const handleToggleUpvote = async (issueId: string) => {
    playHapticSound('vote');
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const nextUpvoted = !target.hasUpvoted;

    setIssues((prev) =>
      prev.map((iss) =>
        iss.id === issueId
          ? {
              ...iss,
              hasUpvoted: nextUpvoted,
              upvotesCount: nextUpvoted ? iss.upvotesCount + 1 : Math.max(0, iss.upvotesCount - 1),
            }
          : iss
      )
    );

    if (isSupabaseConfigured && profile) {
      try {
        if (nextUpvoted) {
          await supabase.from('issue_upvotes').insert({ issue_id: issueId, user_id: profile.id });
        } else {
          await supabase
            .from('issue_upvotes')
            .delete()
            .eq('issue_id', issueId)
            .eq('user_id', profile.id);
        }
      } catch {
        // revert silently if restricted
      }
    }
  };

  const handleSubmitIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSubmitError(null);
    playHapticSound('send');

    if (isSupabaseConfigured && profile) {
      try {
        const { error } = await supabase.from('issues').insert({
          university_id: campus.id,
          author_id: profile.id,
          title: title.trim(),
          description: description.trim(),
          category,
        });
        if (error) {
          setSubmitError(error.message);
          return;
        }
        await loadRadarData();
        setTitle('');
        setDescription('');
        setIsReportOpen(false);
        return;
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Could not save issue.');
        return;
      }
    }

    const newIssue: CampusIssue = {
      id: generateId(),
      universityId: campus.id,
      universityName: campus.name,
      authorId: profile?.id || 'anon',
      authorHandle: profile?.handle || 'CampusStudent',
      title: title.trim(),
      description: description.trim(),
      category,
      status: 'open',
      upvotesCount: 0,
      commentsCount: 0,
      hasUpvoted: false,
      createdAt: new Date().toISOString(),
    };
    setIssues([newIssue, ...issues]);
    setTitle('');
    setDescription('');
    setIsReportOpen(false);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-amber)] text-neutral-950 shadow-sm">
              <Radio className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-mono text-base sm:text-lg font-extrabold text-[var(--text)]">
                The Radar · Campus Pulse
              </h1>
              <p className="text-xs text-[var(--muted)]">
                Auto-collected complaints, suggestions, compliments &amp; ratings for {campus.name}{' '}
                — visible to all students
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                void loadRadarData();
              }}
              aria-label="Refresh radar"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]"
            >
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                setIsReportOpen(true);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-amber)] px-4 font-mono text-xs font-extrabold text-neutral-950 shadow-sm transition-transform active:scale-95"
            >
              <Plus size={15} /> Report Issue
            </button>
          </div>
        </div>

        {/* View Tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('pulse')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
                activeTab === 'pulse'
                  ? 'bg-[var(--accent-amber)] text-neutral-950'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Sparkles size={13} /> Auto Pulse ({windowedPulse.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('issues')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
                activeTab === 'issues'
                  ? 'bg-[var(--accent-blue)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Info size={13} /> Issue Tracker ({issues.length})
            </button>
          </div>

          {activeTab === 'pulse' && (
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
              <button
                type="button"
                onClick={() => setTimeWindow('weekly')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-mono text-xs font-bold ${
                  timeWindow === 'weekly'
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--muted)]'
                }`}
              >
                <Calendar size={12} /> Weekly (7d)
              </button>
              <button
                type="button"
                onClick={() => setTimeWindow('monthly')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-mono text-xs font-bold ${
                  timeWindow === 'monthly'
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--muted)]'
                }`}
              >
                <Calendar size={12} /> Monthly (30d)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* AUTO-COLLECTED PULSE TAB */}
      {activeTab === 'pulse' && (
        <div className="space-y-4">
          {/* Category Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(Object.keys(PULSE_META) as RadarPulseCategory[]).map((cat) => {
              const meta = PULSE_META[cat];
              const Icon = meta.icon;
              const count = pulseCounts[cat];
              const pct =
                windowedPulse.length > 0 ? Math.round((count / windowedPulse.length) * 100) : 0;
              const isSelected = pulseFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setPulseFilter(isSelected ? 'all' : cat);
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all active:scale-[0.98] ${
                    isSelected
                      ? 'border-[var(--text)] bg-[var(--surface)] shadow-md'
                      : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl text-white ${meta.bg}`}
                    >
                      <Icon size={16} />
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[var(--muted)]">
                      {pct}%
                    </span>
                  </div>
                  <span className="mt-3 font-mono text-2xl font-extrabold text-[var(--text)]">
                    {count}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--muted)]">
                    {meta.label}
                  </span>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div
                      className={`h-full rounded-full ${meta.bg}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <p className="font-mono text-[11px] text-[var(--muted)]">
            Showing {displayedPulse.length} anonymous {timeWindow === 'weekly' ? '7-day' : '30-day'}{' '}
            summary signal
            {displayedPulse.length === 1 ? '' : 's'} detected across campus activity &amp; chats.
            Sources and verbatim messages are never shown.
          </p>

          {displayedPulse.length === 0 ? (
            <EmptyState
              icon={<Radio className="h-7 w-7" />}
              title={`No ${timeWindow} signals yet`}
              description="As complaints, suggestions, compliments, or ratings surface across campus posts and chats, Radar summarizes what each issue is about and which campus it affects — without revealing the source."
            />
          ) : (
            <div className="space-y-3">
              <AnimatePresence initial={false}>
                {displayedPulse.map((item) => {
                  const meta = PULSE_META[item.category];
                  const Icon = meta.icon;
                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold text-white ${meta.bg}`}
                          >
                            <Icon size={11} /> {meta.label}
                          </span>
                          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text)]">
                            {item.topic}
                          </span>
                          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--muted)]">
                            Affects: {item.campusName}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-[var(--muted)]">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm leading-relaxed text-[var(--text)]">
                        {item.summary}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.matchedKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--muted)]"
                          >
                            #{kw}
                          </span>
                        ))}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* MANUAL ISSUE TRACKER TAB */}
      {activeTab === 'issues' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-xl px-3 py-1.5 font-mono text-xs font-bold ${
                selectedCategory === 'all'
                  ? 'bg-[var(--accent-blue)] text-white'
                  : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              All ({issues.length})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3 py-1.5 font-mono text-xs font-bold ${
                  selectedCategory === cat
                    ? 'bg-[var(--accent-blue)] text-white'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredIssues.length === 0 ? (
            <EmptyState
              icon={<Info className="h-7 w-7" />}
              title="No reported issues yet"
              description="Submit a structured campus issue to track progress and let fellow students upvote it."
              actionLabel="Report Issue"
              onAction={() => setIsReportOpen(true)}
            />
          ) : (
            <div className="space-y-3">
              {filteredIssues.map((iss) => (
                <div
                  key={iss.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-blue)]">
                          {iss.category}
                        </span>
                        <span className="rounded-full border border-[var(--border)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--muted)]">
                          {iss.status.replace('_', ' ')}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--muted)]">
                          {formatRelativeTime(iss.createdAt)}
                        </span>
                      </div>
                      <h3 className="mt-2 font-mono text-sm font-bold text-[var(--text)]">
                        {iss.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                        {iss.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleUpvote(iss.id)}
                      className={`flex shrink-0 flex-col items-center gap-0.5 rounded-xl border px-3 py-2 font-mono text-xs font-bold transition-transform active:scale-95 ${
                        iss.hasUpvoted
                          ? 'border-transparent bg-[var(--accent-amber)] text-neutral-950'
                          : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      <ThumbsUp size={14} />
                      <span>{iss.upvotesCount}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Report Issue Modal */}
      <Modal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        title="Report a Campus Issue"
      >
        <form onSubmit={(e) => void handleSubmitIssue(e)} className="space-y-4">
          {submitError && (
            <p className="rounded-xl bg-[var(--accent-crimson)]/15 px-3 py-2 font-mono text-xs text-[var(--accent-crimson)]">
              {submitError}
            </p>
          )}
          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Library Wi-Fi outage on 2nd floor"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-amber)]"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as IssueCategory)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-amber)]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Details
            </label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue clearly so others can verify and upvote it."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-amber)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsReportOpen(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 font-mono text-xs font-bold text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent-amber)] px-4 py-2 font-mono text-xs font-extrabold text-neutral-950"
            >
              Submit to Radar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
