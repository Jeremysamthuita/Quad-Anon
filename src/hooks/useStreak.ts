import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '../lib/storage';

const STREAK_KEY = 'quadanon.streak';
const STREAK_EVENT = 'quadanon:streak-update';

export interface StreakData {
  count: number;
  best: number;
  lastDate: string; // YYYY-MM-DD
  todayActions: number;
}

function getTodayKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function readStreak(): StreakData {
  const today = getTodayKey();
  const yesterday = getTodayKey(-1);
  const saved = safeStorage.getItem<StreakData | null>(STREAK_KEY, null);
  if (!saved) {
    return { count: 0, best: 0, lastDate: '', todayActions: 0 };
  }
  if (saved.lastDate === today) return saved;
  if (saved.lastDate === yesterday && saved.count > 0) {
    return { ...saved, todayActions: 0 };
  }
  return { count: 0, best: saved.best || 0, lastDate: saved.lastDate, todayActions: 0 };
}

export function useStreak() {
  const [streak, setStreak] = useState<StreakData>(() => readStreak());

  useEffect(() => {
    const sync = () => setStreak(readStreak());
    window.addEventListener(STREAK_EVENT, sync);
    return () => window.removeEventListener(STREAK_EVENT, sync);
  }, []);

  const recordAction = useCallback(() => {
    const today = getTodayKey();
    const yesterday = getTodayKey(-1);
    const saved = safeStorage.getItem<StreakData | null>(STREAK_KEY, null);

    let next: StreakData;
    if (!saved) {
      next = { count: 1, best: 1, lastDate: today, todayActions: 1 };
    } else if (saved.lastDate === today) {
      next = {
        ...saved,
        todayActions: saved.todayActions + 1,
      };
    } else if (saved.lastDate === yesterday) {
      const nextCount = saved.count + 1;
      next = {
        count: nextCount,
        best: Math.max(saved.best || 1, nextCount),
        lastDate: today,
        todayActions: 1,
      };
    } else {
      next = {
        count: 1,
        best: Math.max(saved.best || 1, 1),
        lastDate: today,
        todayActions: 1,
      };
    }

    safeStorage.setItem(STREAK_KEY, next);
    setStreak(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STREAK_EVENT));
    }
    return next;
  }, []);

  return { streak, recordAction };
}
