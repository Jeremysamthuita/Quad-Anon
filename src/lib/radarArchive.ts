import { safeStorage } from './storage';
import { isSupabaseConfigured, supabase } from './supabase';

export type RadarPulseCategory = 'complaint' | 'suggestion' | 'compliment' | 'rating';

export interface ArchivedRadarSignal {
  id: string;
  category: RadarPulseCategory;
  topic: string;
  summary: string;
  campusName: string;
  matchedKeywords: string[];
  createdAt: string;
  expiresAt: string;
}

export const RADAR_ARCHIVE_KEY = 'quadanon.radar_archived_signals';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const KEYWORD_RULES: Record<RadarPulseCategory, RegExp[]> = {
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

export const TOPIC_RULES: Array<{ topic: string; regex: RegExp }> = [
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

export function stripInternalMarkers(raw: string): string {
  return raw
    .replace(/\n\[\[RX:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[REPLY:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[QUAD_META:[\s\S]*?\]\]/g, '')
    .replace(/\n\[\[SONG:[\s\S]*?\]\]/g, '')
    .replace(/^\[PACKET\]\s*/i, '')
    .trim();
}

export function detectTopic(text: string): string {
  for (const rule of TOPIC_RULES) {
    if (rule.regex.test(text)) return rule.topic;
  }
  return 'General Campus';
}

export function distillPhrase(rawText: string): string {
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

export function classifyContent(
  text: string
): { category: RadarPulseCategory; matches: string[] } | null {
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

export function summarizeSignal(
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

export function loadArchivedRadarSignals(): ArchivedRadarSignal[] {
  const now = Date.now();
  const raw = safeStorage.getItem<ArchivedRadarSignal[]>(RADAR_ARCHIVE_KEY, []);
  const active = Array.isArray(raw)
    ? raw.filter((item) => new Date(item.expiresAt).getTime() > now)
    : [];
  if (active.length !== raw.length) {
    safeStorage.setItem(RADAR_ARCHIVE_KEY, active);
  }
  return active;
}

/**
 * Snapshots anonymized weekly/monthly Radar summaries for a user's active items
 * before their account and content are permanently deleted from Supabase.
 * No user ID, handle, source type, or raw message text is retained.
 */
export async function archiveUserRadarSignals(
  userId: string,
  campusShortCode: string
): Promise<void> {
  if (!isSupabaseConfigured || !userId) return;
  try {
    const cutoffIso = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();
    const [wRes, pRes, mRes] = await Promise.all([
      supabase
        .from('whispers')
        .select('id, caption, created_at')
        .eq('author_id', userId)
        .gte('created_at', cutoffIso)
        .limit(100),
      supabase
        .from('posts')
        .select('id, content_text, created_at')
        .eq('author_id', userId)
        .gte('created_at', cutoffIso)
        .limit(100),
      supabase
        .from('messages')
        .select('id, content, created_at')
        .eq('sender_id', userId)
        .gte('created_at', cutoffIso)
        .limit(100),
    ]);

    const existing = loadArchivedRadarSignals();
    const byId = new Map<string, ArchivedRadarSignal>(existing.map((s) => [s.id, s]));

    const addIfSignal = (rawId: string, rawText: string, createdAt: string) => {
      const clean = stripInternalMarkers(rawText || '');
      if (!clean || clean.startsWith('[EXAM_COUNTDOWN]')) return;
      const hit = classifyContent(clean);
      if (!hit) return;
      const topic = detectTopic(clean);
      const createdMs = new Date(createdAt).getTime();
      const expiresAt = new Date(createdMs + THIRTY_DAYS_MS).toISOString();
      if (new Date(expiresAt).getTime() <= Date.now()) return;

      byId.set(rawId, {
        id: rawId,
        category: hit.category,
        topic,
        summary: summarizeSignal(hit.category, clean, topic, campusShortCode),
        campusName: campusShortCode,
        matchedKeywords: hit.matches,
        createdAt,
        expiresAt,
      });
    };

    (wRes.data || []).forEach((w) => addIfSignal(`arch-${w.id}`, w.caption || '', w.created_at));
    (pRes.data || []).forEach((p) =>
      addIfSignal(`arch-${p.id}`, p.content_text || '', p.created_at)
    );
    (mRes.data || []).forEach((m) => addIfSignal(`arch-${m.id}`, m.content || '', m.created_at));

    safeStorage.setItem(RADAR_ARCHIVE_KEY, Array.from(byId.values()));
  } catch {
    // Do not block account deletion if archiving encounters a transient error
  }
}
