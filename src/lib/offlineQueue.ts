import { safeStorage } from './storage';
import { isSupabaseConfigured, supabase } from './supabase';

export type OfflineActionType = 'whisper' | 'dm';

export interface QueuedOfflineItem {
  id: string;
  type: OfflineActionType;
  payload: Record<string, unknown>;
  createdAt: string;
}

const QUEUE_KEY = 'quadanon.offlineQueue';
const QUEUE_EVENT = 'quadanon:offline-queue-update';

function notify() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
  }
}

export function getOfflineQueue(): QueuedOfflineItem[] {
  return safeStorage.getItem<QueuedOfflineItem[]>(QUEUE_KEY, []);
}

export function enqueueOfflineItem(
  type: OfflineActionType,
  payload: Record<string, unknown>
): QueuedOfflineItem {
  const item: QueuedOfflineItem = {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    payload,
    createdAt: new Date().toISOString(),
  };
  const next = [...getOfflineQueue(), item];
  safeStorage.setItem(QUEUE_KEY, next);
  notify();
  return item;
}

export function removeOfflineItem(id: string): void {
  const next = getOfflineQueue().filter((item) => item.id !== id);
  safeStorage.setItem(QUEUE_KEY, next);
  notify();
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0 || !isSupabaseConfigured || !navigator.onLine) {
    return { synced: 0, remaining: queue.length };
  }

  let synced = 0;
  const remaining: QueuedOfflineItem[] = [];

  for (const item of queue) {
    try {
      if (item.type === 'whisper') {
        const { error } = await supabase.from('whispers').insert(item.payload as never);
        if (!error) {
          synced += 1;
        } else {
          remaining.push(item);
        }
      } else if (item.type === 'dm') {
        const { error } = await supabase.from('messages').insert(item.payload as never);
        if (!error) {
          synced += 1;
        } else {
          remaining.push(item);
        }
      }
    } catch {
      remaining.push(item);
    }
  }

  safeStorage.setItem(QUEUE_KEY, remaining);
  notify();
  return { synced, remaining: remaining.length };
}

export const OFFLINE_QUEUE_EVENT = QUEUE_EVENT;
