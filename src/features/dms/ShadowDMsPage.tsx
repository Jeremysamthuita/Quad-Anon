import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Conversation, DirectMessage } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { IconTooltip } from '../../components/IconTooltip';
import { QRConnectModal } from './QRConnectModal';
import { useShakeGesture } from '../../hooks/useShakeGesture';
import { useStreak } from '../../hooks/useStreak';
import { formatRelativeTime, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  Send,
  Plus,
  Clock,
  ArrowLeft,
  MessageSquare,
  QrCode,
  ScanLine,
  Smartphone,
} from 'lucide-react';

export const ShadowDMsPage: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [qrTab, setQrTab] = useState<'my-code' | 'scan'>('my-code');
  const [targetHandle, setTargetHandle] = useState('');
  const [selectedTTL, setSelectedTTL] = useState<'snap' | '1h' | '24h' | '1w'>('24h');
  const [messageText, setMessageText] = useState('');
  const [messages, setMessages] = useState<Record<string, DirectMessage[]>>({});
  const [isThrowingMsg, setIsThrowingMsg] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const openOrCreateByHandle = useCallback(
    (rawHandle: string, ttl: 'snap' | '1h' | '24h' | '1w' = '24h') => {
      const cleaned = rawHandle.trim().replace(/^@/, '');
      if (!cleaned) return;

      setConversations((prev) => {
        const existing = prev.find(
          (c) => c.participantHandle.toLowerCase() === cleaned.toLowerCase()
        );
        if (existing) {
          setActiveConversationId(existing.id);
          return prev;
        }
        const newConv: Conversation = {
          id: generateId(),
          universityId: campus.id,
          participantId: generateId(),
          participantHandle: cleaned,
          participantAvatar: 'cyber_neko',
          unreadCount: 0,
          ttlDuration: ttl,
          createdAt: new Date().toISOString(),
        };
        setActiveConversationId(newConv.id);
        return [newConv, ...prev];
      });
    },
    [campus.id]
  );

  // Auto-connect when arriving via QR code link or Proximity Spark (?connect=<handle>)
  useEffect(() => {
    const connectHandle = searchParams.get('connect');
    if (connectHandle) {
      playHapticSound('spark');
      openOrCreateByHandle(connectHandle);
      showToast(`Connected with @${connectHandle.replace(/^@/, '')}`);
      const next = new URLSearchParams(searchParams);
      next.delete('connect');
      next.delete('campus');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, openOrCreateByHandle]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const activeMessages = activeConversationId ? messages[activeConversationId] || [] : [];

  const handleStartConversation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetHandle.trim()) return;
    playHapticSound('click');
    openOrCreateByHandle(targetHandle, selectedTTL);
    setIsNewChatOpen(false);
    setTargetHandle('');
  };

  const dispatchMessage = (viaThrow = false) => {
    if (!messageText.trim() || !activeConversationId) return;

    playHapticSound(viaThrow ? 'throw' : 'dm');
    recordAction();

    const durationMs = {
      snap: 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[activeConversation?.ttlDuration || '24h'];

    const newMsg: DirectMessage = {
      id: generateId(),
      conversationId: activeConversationId,
      senderId: profile?.id || 'anon',
      senderHandle: profile?.handle || 'CampusStudent',
      content: messageText.trim(),
      expiresAt: new Date(Date.now() + durationMs).toISOString(),
      viewOnce: activeConversation?.ttlDuration === 'snap',
      viewedAt: null,
      readAt: null,
      createdAt: new Date().toISOString(),
    };

    const commit = () => {
      setMessages((prev) => ({
        ...prev,
        [activeConversationId]: [...(prev[activeConversationId] || []), newMsg],
      }));

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                lastMessage: newMsg.viewOnce ? '[View-once snap]' : newMsg.content,
                lastMessageTime: 'just now',
              }
            : c
        )
      );

      setMessageText('');
      setIsThrowingMsg(false);
      if (viaThrow) showToast('DM thrown!');
    };

    if (viaThrow) {
      setIsThrowingMsg(true);
      window.setTimeout(commit, 320);
    } else {
      commit();
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    dispatchMessage(false);
  };

  // Shake device like throwing to send the typed DM
  useShakeGesture({
    enabled: Boolean(activeConversationId && messageText.trim()),
    onShake: () => dispatchMessage(true),
  });

  return (
    <div className="mx-auto flex h-[calc(100vh-8.25rem)] min-h-[520px] max-w-4xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
      {/* Feedback Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.92 }}
            className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full bg-[var(--accent-emerald)] px-5 py-2 font-mono text-xs font-extrabold text-white shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-1 flex-col md:flex-row min-h-0">
        {/* Left Side: Conversation List */}
        <aside
          aria-label="Direct message conversations"
          className={`flex w-full flex-col border-r border-[var(--border)] md:w-80 ${
            activeConversationId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* List Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] p-4">
            <div className="min-w-0">
              <h1 className="font-mono text-sm font-extrabold text-[var(--text)]">Shadow DMs</h1>
              <p className="font-mono text-[11px] text-[var(--muted)]">
                Disappearing chats · QR connect
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <IconTooltip label="QR Connect" description="Show your QR or scan a friend's">
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setQrTab('my-code');
                    setIsQrOpen(true);
                  }}
                  aria-label="Open QR Connect"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-sky)] text-white transition-transform active:scale-95"
                >
                  <QrCode size={17} />
                </button>
              </IconTooltip>
              <IconTooltip label="New Chat" description="Start a DM using a handle">
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setIsNewChatOpen(true);
                  }}
                  aria-label="Start new shadow direct message"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-emerald)] text-white transition-transform active:scale-95"
                >
                  <Plus size={18} />
                </button>
              </IconTooltip>
            </div>
          </div>

          {/* List Items */}
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center space-y-3 p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-emerald)]/15 text-[var(--accent-emerald)]">
                  <Send size={22} aria-hidden="true" />
                </div>
                <p className="font-mono text-xs font-bold text-[var(--text)]">No open Shadow DMs</p>
                <p className="text-[11px] text-[var(--muted)]">
                  Scan a classmate&apos;s QR code to connect instantly without typing handles.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setQrTab('scan');
                      setIsQrOpen(true);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--accent-sky)] px-4 py-1.5 font-mono text-[11px] font-bold text-white"
                  >
                    <ScanLine size={14} /> Scan QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewChatOpen(true)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--accent-emerald)] px-4 py-1.5 font-mono text-[11px] font-bold text-white"
                  >
                    <Plus size={14} /> By Handle
                  </button>
                </div>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === activeConversationId;
                return (
                  <motion.button
                    key={conv.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      playHapticSound('click');
                      setActiveConversationId(conv.id);
                    }}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors ${
                      isSelected
                        ? 'border border-[var(--accent-emerald)] bg-[var(--accent-emerald)]/12 font-bold'
                        : 'border border-transparent hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] font-mono text-xs font-extrabold text-white">
                      {conv.participantHandle.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between font-mono text-xs">
                        <span className="truncate font-bold text-[var(--text)]">
                          @{conv.participantHandle}
                        </span>
                        <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                          {conv.ttlDuration}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] font-normal text-[var(--muted)]">
                        {conv.lastMessage || 'Ready to whisper...'}
                      </p>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Side: Active Chat View */}
        <section
          aria-label="Active conversation"
          className={`flex flex-1 flex-col bg-[var(--bg)] min-h-0 ${
            !activeConversationId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {activeConversation ? (
            <>
              {/* Chat Header */}
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveConversationId(null)}
                    aria-label="Back to conversations"
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] md:hidden"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] font-mono text-xs font-extrabold text-white">
                    {activeConversation.participantHandle.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-mono text-xs font-extrabold text-[var(--text)]">
                      @{activeConversation.participantHandle}
                    </h2>
                    <p className="flex items-center gap-1 font-mono text-[10px] text-[var(--muted)]">
                      <Clock className="h-3 w-3 text-[var(--accent-amber)]" aria-hidden="true" />
                      <span>Deletes after: {activeConversation.ttlDuration}</span>
                    </p>
                  </div>
                </div>

                <IconTooltip label="My QR Code" description="Show your DM QR code">
                  <button
                    type="button"
                    onClick={() => {
                      setQrTab('my-code');
                      setIsQrOpen(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 font-mono text-[11px] font-bold text-[var(--text)] hover:border-[var(--accent-sky)]"
                  >
                    <QrCode size={14} className="text-[var(--accent-sky)]" />
                    <span className="hidden sm:inline">QR</span>
                  </button>
                </IconTooltip>
              </div>

              {/* Chat Messages */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {activeMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center space-y-2 p-6 text-center font-mono text-xs text-[var(--muted)]">
                    <Clock className="h-6 w-6 text-[var(--accent-amber)]" aria-hidden="true" />
                    <p className="font-bold text-[var(--text)]">No messages yet</p>
                    <p className="max-w-xs text-[11px]">
                      Type below and tap Send — or shake your phone to throw your message.
                    </p>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {activeMessages.map((msg) => {
                      const isMine = msg.senderId === profile?.id;
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 14, scale: 0.94, x: isMine ? 16 : -16 }}
                          animate={{ opacity: 1, y: 0, scale: 1, x: 0 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div className="mb-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[var(--muted)]">
                            <span>@{msg.senderHandle}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(msg.createdAt)}</span>
                          </div>
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-sm ${
                              isMine
                                ? 'rounded-br-sm bg-[var(--accent-teal)] font-semibold text-white'
                                : 'rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                            }`}
                          >
                            {msg.content}
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                )}
              </div>

              {/* Chat Input */}
              <form
                onSubmit={handleSendMessage}
                className={`flex items-center gap-2 border-t border-[var(--border)] bg-[var(--surface)] p-3 ${
                  isThrowingMsg ? 'animate-throw-out' : ''
                }`}
              >
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Write a disappearing DM..."
                  className="min-h-[44px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-emerald)]"
                />

                <IconTooltip label="Throw DM" description="Shake your phone or tap to throw-send" position="top">
                  <button
                    type="button"
                    disabled={!messageText.trim()}
                    onClick={() => dispatchMessage(true)}
                    aria-label="Throw send DM"
                    className="flex min-h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--accent-amber)] bg-[var(--accent-amber)]/15 text-[var(--accent-amber)] disabled:opacity-40"
                  >
                    <Smartphone size={17} />
                  </button>
                </IconTooltip>

                <button
                  type="submit"
                  disabled={!messageText.trim()}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-emerald)] px-4 py-2.5 font-mono text-xs font-extrabold text-white transition-transform active:scale-95 disabled:opacity-40"
                  aria-label="Send message"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center space-y-3 p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-sky)] text-white shadow-sm">
                <MessageSquare className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="font-mono text-sm font-extrabold text-[var(--text)]">
                Select or Scan to Chat
              </h2>
              <p className="max-w-xs text-xs text-[var(--muted)]">
                Pick a peer from the list, show your QR code, or scan a friend&apos;s QR code to connect instantly.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQrTab('my-code');
                  setIsQrOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-sky)] px-5 py-2 font-mono text-xs font-bold text-white shadow-sm"
              >
                <QrCode size={16} /> Show My QR Code
              </button>
            </div>
          )}
        </section>
      </div>

      {/* New Chat Modal */}
      <Modal
        isOpen={isNewChatOpen}
        onClose={() => setIsNewChatOpen(false)}
        title="Start Shadow DM"
        description="Connect by handle or switch to QR Connect."
      >
        <form onSubmit={handleStartConversation} className="space-y-4">
          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Recipient Handle
            </label>
            <input
              type="text"
              value={targetHandle}
              onChange={(e) => setTargetHandle(e.target.value)}
              placeholder="e.g. CyberNeko"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-emerald)]"
              required
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Disappearance Timer
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: 'snap', label: 'View Once' },
                { id: '1h', label: '1 Hour' },
                { id: '24h', label: '24 Hours' },
                { id: '1w', label: '1 Week' },
              ].map((ttl) => (
                <button
                  key={ttl.id}
                  type="button"
                  onClick={() => setSelectedTTL(ttl.id as 'snap' | '1h' | '24h' | '1w')}
                  className={`min-h-[44px] rounded-xl border p-2 font-mono text-xs font-bold transition-colors ${
                    selectedTTL === ttl.id
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-white'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                  }`}
                >
                  {ttl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setIsNewChatOpen(false);
                setQrTab('scan');
                setIsQrOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--accent-sky)] px-3.5 py-2 font-mono text-xs font-bold text-[var(--accent-sky)]"
            >
              <QrCode size={14} /> Scan QR Instead
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsNewChatOpen(false)}
                className="min-h-[44px] rounded-xl px-4 py-2 font-mono text-xs font-semibold text-[var(--muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-full bg-[var(--accent-emerald)] px-5 py-2 font-mono text-xs font-extrabold text-white"
              >
                Open Chat
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* QR Connect Modal */}
      <QRConnectModal
        isOpen={isQrOpen}
        onClose={() => setIsQrOpen(false)}
        initialTab={qrTab}
        onConnectHandle={(scannedHandle) => {
          openOrCreateByHandle(scannedHandle);
          showToast(`Connected via QR with @${scannedHandle}`);
        }}
      />
    </div>
  );
};
