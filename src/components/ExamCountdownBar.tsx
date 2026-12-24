import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { safeStorage } from '../lib/storage';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { ensureProfileSynced } from '../lib/profiles';
import { useAuth } from '../features/auth/AuthContext';
import { playHapticSound } from '../utils/sound';

export interface ExamCountdownItem {
  id: string;
  courseCode: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  authorId?: string;
}

const STORAGE_KEY = 'quadanon.examCountdowns';
const PREFIX = '[EXAM_COUNTDOWN]';

interface ExamCountdownBarProps {
  onSelectCourse?: (code: string) => void;
}

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T09:00:00`).getTime();
  const diff = target - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export const ExamCountdownBar: React.FC<ExamCountdownBarProps> = ({ onSelectCourse }) => {
  const { profile, campus } = useAuth();
  const [exams, setExams] = useState<ExamCountdownItem[]>(() => {
    const cached = safeStorage.getItem<ExamCountdownItem[]>(STORAGE_KEY, []);
    return Array.isArray(cached) ? cached.filter((e) => daysUntil(e.examDate) >= 0) : [];
  });
  const [isAdding, setIsAdding] = useState(false);
  const [courseCode, setCourseCode] = useState('');
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    safeStorage.setItem(
      STORAGE_KEY,
      exams.filter((e) => daysUntil(e.examDate) >= 0)
    );
  }, [exams]);

  const loadExamsFromDb = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('posts')
        .select('id, author_id, content_text, expires_at')
        .like('content_text', `${PREFIX}%`)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error || !data) return;

      const parsed: ExamCountdownItem[] = [];
      data.forEach((row) => {
        try {
          const jsonStr = row.content_text.slice(PREFIX.length);
          const item = JSON.parse(jsonStr) as Partial<ExamCountdownItem>;
          if (item.courseCode && item.examDate && daysUntil(item.examDate) >= 0) {
            parsed.push({
              id: row.id,
              courseCode: item.courseCode,
              title: item.title || 'Exam',
              examDate: item.examDate,
              authorId: row.author_id,
            });
          }
        } catch {
          // skip malformed row
        }
      });

      parsed.sort((a, b) => a.examDate.localeCompare(b.examDate));
      setExams(parsed);
    } catch {
      // keep cached exams visible
    }
  }, []);

  useEffect(() => {
    void loadExamsFromDb();
    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel('quadanon:exam-countdowns:global')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => {
        void loadExamsFromDb();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadExamsFromDb]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !examDate) return;
    playHapticSound('pop');
    setSyncError(null);

    const payloadItem: ExamCountdownItem = {
      id: `exam_${Date.now()}`,
      courseCode: courseCode.trim().toUpperCase(),
      title: title.trim() || 'Exam',
      examDate,
      authorId: profile?.id,
    };

    if (isSupabaseConfigured && profile) {
      try {
        const synced = await ensureProfileSynced({
          id: profile.id,
          universityId: campus.id,
          handle: profile.handle,
          avatarStyle: profile.avatarStyle,
          shortCode: campus.shortCode,
        });
        if (!synced.error) {
          const expiresAt = new Date(
            new Date(`${examDate}T23:59:59`).getTime() + 24 * 60 * 60 * 1000
          ).toISOString();
          const { data: inserted, error } = await supabase
            .from('posts')
            .insert({
              university_id: synced.universityId,
              author_id: synced.userId,
              content_text: `${PREFIX}${JSON.stringify({
                courseCode: payloadItem.courseCode,
                title: payloadItem.title,
                examDate: payloadItem.examDate,
              })}`,
              media_type: 'text',
              expires_at: expiresAt,
            })
            .select('id')
            .maybeSingle();
          if (error) {
            setSyncError(`Saved locally (DB sync failed: ${error.message})`);
          } else if (inserted?.id) {
            payloadItem.id = inserted.id;
          }
        } else {
          setSyncError(`Saved locally (${synced.error})`);
        }
      } catch (err) {
        setSyncError(`Saved locally (${err instanceof Error ? err.message : 'sync error'})`);
      }
    }

    setExams((prev) =>
      [...prev.filter((item) => item.id !== payloadItem.id), payloadItem].sort((a, b) =>
        a.examDate.localeCompare(b.examDate)
      )
    );
    setCourseCode('');
    setTitle('');
    setExamDate('');
    setIsAdding(false);
  };

  const handleDelete = async (id: string) => {
    playHapticSound('click');
    setExams((prev) => prev.filter((item) => item.id !== id));
    if (isSupabaseConfigured && !id.startsWith('exam_')) {
      try {
        await supabase.from('posts').delete().eq('id', id);
      } catch {
        // ignore if not author
      }
    }
  };

  const upcoming = exams.filter((e) => daysUntil(e.examDate) >= 0);

  return (
    <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-amber)] text-neutral-950">
            <CalendarClock size={16} />
          </div>
          <div>
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-[var(--text)]">
              Exam Countdowns
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              Shared live across QuadAnon · tap a course code to filter docs
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsAdding((v) => !v)}
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-xs font-bold text-[var(--text)] hover:border-[var(--accent-amber)]"
        >
          <Plus size={13} /> {isAdding ? 'Close' : 'Add Exam'}
        </button>
      </div>

      {syncError && (
        <p className="mt-2 font-mono text-[10px] font-bold text-[var(--accent-crimson)]">
          {syncError}
        </p>
      )}

      {isAdding && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-4"
        >
          <input
            type="text"
            required
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
            placeholder="Course (e.g. CSC 214)"
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Paper title (optional)"
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--text)] outline-none"
          />
          <input
            type="date"
            required
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent-amber)] px-3 py-2 font-mono text-xs font-extrabold text-neutral-950"
          >
            Save Countdown
          </button>
        </form>
      )}

      {upcoming.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {upcoming.map((ex) => {
            const left = daysUntil(ex.examDate);
            return (
              <div
                key={ex.id}
                className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => onSelectCourse?.(ex.courseCode)}
                  className="text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-[var(--accent-sky)]">
                      {ex.courseCode}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                        left <= 3
                          ? 'bg-[var(--accent-crimson)] text-white'
                          : 'bg-[var(--accent-amber)] text-neutral-950'
                      }`}
                    >
                      {left === 0 ? 'TODAY' : `${left}d left`}
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--muted)]">{ex.title}</p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(ex.id)}
                  aria-label={`Remove ${ex.courseCode} countdown`}
                  className="rounded-lg p-1 text-[var(--muted)] hover:text-[var(--accent-crimson)]"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
