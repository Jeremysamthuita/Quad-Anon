import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Radio,
  Heart,
  Sparkles,
  Edit3,
  RotateCcw,
  Check,
  Send,
  X,
  Users,
  Info,
} from 'lucide-react';
import { Modal } from '../../components/Modal';
import { AvatarMask } from '../../components/AvatarMask';
import {
  DISTANCE_TARGET_CM,
  HOLD_SECONDS_REQUIRED,
  useProximity,
} from './ProximityContext';
import { playHapticSound } from '../../utils/sound';

export const ProximityModal: React.FC = () => {
  const navigate = useNavigate();
  const {
    enabled,
    toggleEnabled,
    customMessage,
    setCustomMessage,
    resetMessage,
    peers,
    selectedPeerId,
    selectPeer,
    isHoldingClose,
    setHoldingClose,
    holdSeconds,
    triggerDemoSpark,
    isModalOpen,
    closeModal,
  } = useProximity();

  const [savedNotice, setSavedNotice] = useState(false);

  const progress = Math.min(100, Math.round((holdSeconds / HOLD_SECONDS_REQUIRED) * 100));
  const remaining = Math.max(0, HOLD_SECONDS_REQUIRED - holdSeconds);

  const handleSaveToast = () => {
    playHapticSound('click');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <Modal
      isOpen={isModalOpen}
      onClose={closeModal}
      title="Nearby Spark"
      description={`Mutual close-range connect (~${DISTANCE_TARGET_CM}cm for ${HOLD_SECONDS_REQUIRED}s)`}
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Enable Toggle Card */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors ${
                enabled
                  ? 'bg-[var(--accent-emerald)] text-white'
                  : 'bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]'
              }`}
            >
              <Radio size={20} className={enabled ? 'animate-pulse' : ''} />
            </div>
            <div>
              <div className="font-mono text-xs font-bold text-[var(--text)]">
                {enabled ? 'Discovery Active' : 'Discovery Paused'}
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                Only connects when both users turn this ON
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={toggleEnabled}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              enabled ? 'bg-[var(--accent-emerald)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow ${
                enabled ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        {/* 15cm / 30s Interactive Radar Hold Area */}
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-5 text-center">
          <div className="relative mx-auto mb-3 flex h-28 w-28 items-center justify-center">
            {(enabled || isHoldingClose) && (
              <>
                <span
                  aria-hidden="true"
                  className="animate-pulse-ring absolute inset-0 rounded-full border-2 border-[var(--accent-emerald)]"
                />
                <span
                  aria-hidden="true"
                  className="animate-pulse-ring absolute inset-3 rounded-full border-2 border-[var(--accent-coral)]"
                  style={{ animationDelay: '0.6s' }}
                />
              </>
            )}

            <button
              type="button"
              disabled={!enabled}
              onClick={() => {
                playHapticSound('pop');
                setHoldingClose(!isHoldingClose);
              }}
              className={`relative z-10 flex h-20 w-20 flex-col items-center justify-center rounded-full font-mono text-xs font-extrabold transition-transform active:scale-95 disabled:opacity-45 ${
                isHoldingClose
                  ? 'bg-[var(--accent-coral)] text-white shadow-lg'
                  : 'bg-[var(--accent-emerald)] text-white shadow-md'
              }`}
            >
              {isHoldingClose ? (
                <>
                  <span className="text-lg leading-none">{remaining}s</span>
                  <span className="text-[9px] uppercase opacity-90">Holding</span>
                </>
              ) : (
                <>
                  <Heart size={22} fill="currentColor" />
                  <span className="mt-0.5 text-[9px] uppercase">15cm</span>
                </>
              )}
            </button>
          </div>

          <p className="font-mono text-xs font-bold text-[var(--text)]">
            {!enabled
              ? 'Turn on Discovery to find nearby classmates'
              : isHoldingClose
              ? `Keep phones within ${DISTANCE_TARGET_CM}cm for ${remaining}s more...`
              : `Tap to confirm phones are within ${DISTANCE_TARGET_CM}cm`}
          </p>

          {/* Progress Bar */}
          <div className="mx-auto mt-3 h-2.5 max-w-xs overflow-hidden rounded-full bg-[var(--surface-2)]">
            <motion.div
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.35 }}
              className="h-full rounded-full bg-[var(--accent-emerald)]"
            />
          </div>

          {/* Nearby Peers List */}
          {enabled && (
            <div className="mt-4 text-left">
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                <span className="inline-flex items-center gap-1">
                  <Users size={12} /> Active Nearby ({peers.length})
                </span>
                <button
                  type="button"
                  onClick={triggerDemoSpark}
                  className="text-[var(--accent-blue)] hover:underline"
                >
                  Preview Notification
                </button>
              </div>
              {peers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-3 text-center text-[11px] text-[var(--muted)]">
                  Waiting for another student on campus with Nearby Spark enabled...
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {peers.map((peer) => {
                    const selected = (selectedPeerId || peers[0]?.id) === peer.id;
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => selectPeer(peer.id)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-mono transition-colors ${
                          selected
                            ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)]/15 font-bold text-[var(--text)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        <AvatarMask avatarStyle={peer.avatarStyle} size={20} />
                        <span>@{peer.handle}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Editable Notification Message */}
        <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <div className="flex items-center justify-between">
            <label
              htmlFor="proximity-msg-input"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--text)]"
            >
              <Edit3 size={14} className="text-[var(--accent-amber)]" />
              Your Spark Notification
            </label>
            <button
              type="button"
              onClick={() => {
                resetMessage();
                handleSaveToast();
              }}
              className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--muted)] hover:text-[var(--text)]"
            >
              <RotateCcw size={11} /> Reset
            </button>
          </div>
          <textarea
            id="proximity-msg-input"
            rows={2}
            maxLength={200}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            placeholder="Write a cute message sent when you connect..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs text-[var(--text)] outline-none focus:border-[var(--accent-emerald)]"
          />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] text-[var(--muted)]">
              {customMessage.length}/200 characters · Saved on this device
            </span>
            <button
              type="button"
              onClick={handleSaveToast}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-emerald)] px-2.5 py-1 font-mono text-[10px] font-bold text-white"
            >
              {savedNotice ? <Check size={12} /> : <Sparkles size={12} />}
              {savedNotice ? 'Saved!' : 'Save Note'}
            </button>
          </div>
        </div>

        {/* Browser Hardware Note */}
        <p className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[10px] leading-relaxed text-[var(--muted)]">
          <Info size={13} className="mt-0.5 shrink-0 text-[var(--accent-sky)]" />
          <span>
            Web browsers can&apos;t measure exact 15cm physical distance directly without native UWB hardware, so both users confirm close range together for 30 seconds over real-time campus presence. No database tables are altered.
          </span>
        </p>
      </div>
    </Modal>
  );
};

export const ProximitySparkToast: React.FC = () => {
  const navigate = useNavigate();
  const { notification, dismissNotification, closeModal } = useProximity();

  return (
    <AnimatePresence>
      {notification && (
        <motion.div
          role="dialog"
          aria-live="polite"
          initial={{ opacity: 0, y: -32, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -24, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          className="fixed left-1/2 top-20 z-50 w-[calc(100%-24px)] max-w-md -translate-x-1/2 rounded-3xl border-2 border-[var(--accent-coral)] bg-[var(--surface)] p-5 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <motion.div
                animate={{ scale: [1, 1.15, 1] }}
                transition={{ duration: 1.2, repeat: Infinity }}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-coral)] text-white"
              >
                <Heart size={22} fill="currentColor" />
              </motion.div>
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent-coral)]">
                  30s Close-Range Spark!
                </div>
                <h3 className="text-sm font-extrabold text-[var(--text)]">
                  You & @{notification.peerHandle} connected!
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissNotification}
              aria-label="Dismiss spark notification"
              className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <X size={16} />
            </button>
          </div>

          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs leading-relaxed text-[var(--text)]">
            &ldquo;{notification.messageFromPeer}&rdquo;
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playHapticSound('dm');
                const handle = notification.peerHandle;
                dismissNotification();
                closeModal();
                navigate(`/dms?connect=${encodeURIComponent(handle)}`);
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent-emerald)] px-4 py-2 font-mono text-xs font-bold text-white transition-transform active:scale-95"
            >
              <Send size={14} /> Say Hi in DMs
            </button>
            <button
              type="button"
              onClick={dismissNotification}
              className="min-h-[44px] rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 font-mono text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
            >
              Later
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
