import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { flushOfflineQueue, getOfflineQueue, OFFLINE_QUEUE_EVENT } from '../lib/offlineQueue';
import { IconTooltip } from './IconTooltip';

export const OfflineStatusPill: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queuedCount, setQueuedCount] = useState(() => getOfflineQueue().length);
  const [isSyncing, setIsSyncing] = useState(false);

  const syncNow = async () => {
    if (!navigator.onLine || isSyncing) return;
    setIsSyncing(true);
    try {
      await flushOfflineQueue();
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => setIsOnline(false);
    const handleQueue = () => setQueuedCount(getOfflineQueue().length);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueue);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueue);
    };
  }, []);

  if (isOnline && queuedCount === 0) return null;

  return (
    <IconTooltip
      label={!isOnline ? 'Offline Mode' : `${queuedCount} queued`}
      description={
        !isOnline
          ? 'Posts & DMs are queued locally and will auto-send when back online'
          : 'Tap to sync queued offline messages now'
      }
    >
      <button
        type="button"
        onClick={() => void syncNow()}
        aria-label={!isOnline ? 'Offline mode' : `Sync ${queuedCount} queued items`}
        className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90 ${
          !isOnline ? 'text-[var(--accent-crimson)]' : 'text-[var(--accent-amber)]'
        }`}
      >
        {!isOnline ? (
          <WifiOff size={18} />
        ) : (
          <RefreshCw size={17} className={isSyncing ? 'animate-spin' : ''} />
        )}
        {queuedCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent-amber)] px-0.5 font-mono text-[9px] font-extrabold leading-none text-neutral-950">
            {queuedCount}
          </span>
        )}
      </button>
    </IconTooltip>
  );
};
