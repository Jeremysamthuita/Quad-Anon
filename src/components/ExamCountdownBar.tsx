import React, { useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { safeStorage } from '../lib/storage';
import { playHapticSound } from '../utils/sound';

export interface ExamCountdownItem {
  id: string;
  courseCode: string;
  title: string;
  examDate: string; // YYYY-MM-DD
}

const STORAGE_KEY = 'quadanon.examCountdowns';

interface ExamCountdownBarProps {
  onSelectCourse?: (code: string) => void;
}

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T09:00:00`).getTime();
  const diff = target - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export const ExamCountdownBar: React.FC<ExamCountdownBarProps> = ({ onSelectCourse }) => {
  const [exams, setExams] = useState<ExamCountdownItem[]>(() =>
    safeStorage.getItem<ExamCountdownItem[]>(STORAGE_KEY, [])
  );
  const [isAdding, setIsAdding] = useState(false);
  const [courseCode, setCourseCode] = useState('');
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState('');

  useEffect(() => {
    safeStorage.setItem(STORAGE_KEY, exams);
  }, [exams]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !examDate) return;
    playHapticSound('pop');
    const next: ExamCountdownItem = {
      id: `exam_${Date.now()}`,
      courseCode: courseCode.trim().toUpperCase(),
      title: title.trim() || 'Exam',
      examDate,
    };
    setExams((prev) => [...prev, next].sort((a, b) => a.examDate.localeCompare(b.examDate)));
    setCourseCode('');
    setTitle('');
    setExamDate('');
    setIsAdding(false);
  };

  const handleDelete = (id: string) => {
    playHapticSound('click');
    setExams((prev) => prev.filter((item) => item.id !== id));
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
              Track your upcoming papers &amp; tap a course code to filter study docs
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

      {isAdding && (
        <form
          onSubmit={handleAdd}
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
                  onClick={() => handleDelete(ex.id)}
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
