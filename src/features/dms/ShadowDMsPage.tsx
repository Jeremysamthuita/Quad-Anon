import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Conversation, DirectMessage } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { IconTooltip } from '../../components/IconTooltip';
import { QRConnectModal } from './QRConnectModal';
import { useShakeGesture } from '../../hooks/useShakeGesture';
import { useStreak } from '../../hooks/useStreak';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  fetchProfilesMap,
  lookupProfileByHandle,
  searchProfilesByHandle,
  listRecentProfiles,
  ProfilePreview,
  triggerExpiredCleanup,
} from '../../lib/profiles';
import { formatRelativeTime, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import { pickSupportedAudioMimeType } from '../../utils/voiceEffects';
import {
  Send,
  Plus,
  Clock,
  ArrowLeft,
  MessageSquare,
  QrCode,
  ScanLine,
  Smartphone,
  CheckCheck,
  Ghost,
  Search,
  Loader2,
  UserCheck,
  Reply,
  X,
  Mic,
  Square,
  Play,
  Gift,
  Eye,
  EyeOff,
  Sparkles,
  Smile,
} from 'lucide-react';

interface RichMessage extends DirectMessage {
  replyTo?: { sender: string; text: string };
  reactions?: string[];
  isRedPacket?: boolean;
  packetOpened?: boolean;
  voiceDurationSec?: number;
  voiceUrl?: string;
}

interface RichConversation extends Conversation {
  isSynced?: boolean;
}

const QUICK_REACTIONS = ['🔥', '😂', '❤️', '👏', '😮'];
const RX_MARKER = '\n[[RX:';
const REPLY_MARKER = '\n[[REPLY:';

type DmReplyMeta = { sender: string; text: string };

function decodeDmMeta(raw: string): {
  text: string;
  reactions: string[];
  replyTo?: DmReplyMeta;
} {
  let working = raw;
  let reactions: string[] = [];
  let replyTo: DmReplyMeta | undefined;

  const rxIdx = working.lastIndexOf(RX_MARKER);
  if (rxIdx !== -1 && working.endsWith(']]')) {
    const jsonPart = working.slice(rxIdx + RX_MARKER.length, -2);
    try {
      const parsed = JSON.parse(jsonPart);
      if (Array.isArray(parsed)) {
        reactions = parsed.filter((item): item is string => typeof item === 'string');
        working = working.slice(0, rxIdx);
      }
    } catch {
      // keep raw text if reaction marker is malformed
    }
  }

  const replyIdx = working.lastIndexOf(REPLY_MARKER);
  if (replyIdx !== -1 && working.endsWith(']]')) {
    const jsonPart = working.slice(replyIdx + REPLY_MARKER.length, -2);
    try {
      const parsed = JSON.parse(jsonPart);
      if (parsed && typeof parsed.sender === 'string' && typeof parsed.text === 'string') {
        replyTo = { sender: parsed.sender, text: parsed.text };
        working = working.slice(0, replyIdx);
      }
    } catch {
      // keep raw text if reply marker is malformed
    }
  }

  return { text: working, reactions, replyTo };
}

function encodeDmMeta(text: string, reactions: string[], replyTo?: DmReplyMeta): string {
  const clean = decodeDmMeta(text).text;
  let out = clean;
  if (replyTo && replyTo.text.trim()) {
    out += `${REPLY_MARKER}${JSON.stringify({
      sender: replyTo.sender,
      text: replyTo.text.slice(0, 140),
    })}]]`;
  }
  if (reactions.length > 0) {
    const unique = Array.from(new Set(reactions));
    out += `${RX_MARKER}${JSON.stringify(unique)}]]`;
  }
  return out;
}
const RED_PACKET_PROMPTS = [
  'Plot twist: this chat might just be the highlight of my whole day.',
  'Be honest… are you always this charming or are you showing off for me?',
  'Quick confession: you definitely make this conversation hard to close.',
  'No pressure, just curious — when are we upgrading from texting to a real hangout?',
  'Cheeky dare: drop your boldest honest thought about this chat right now.',
  'Random verdict: 10/10 vibe. Would definitely reply too fast again.',
];

const BALLOON_PARTICLES = [
  { emoji: '🎈', x: -135, y: -210, rotate: -18, delay: 0.0, duration: 1.05, color: '#ef4444' },
  { emoji: '🎈', x: -85, y: -260, rotate: -10, delay: 0.05, duration: 1.15, color: '#f59e0b' },
  { emoji: '🎈', x: -35, y: -230, rotate: 8, delay: 0.02, duration: 1.0, color: '#10b981' },
  { emoji: '🎈', x: 20, y: -275, rotate: -6, delay: 0.07, duration: 1.2, color: '#3b82f6' },
  { emoji: '🎈', x: 75, y: -245, rotate: 14, delay: 0.03, duration: 1.1, color: '#ec4899' },
  { emoji: '🎈', x: 130, y: -200, rotate: 20, delay: 0.08, duration: 1.05, color: '#f97316' },
  { emoji: '🎈', x: -105, y: -150, rotate: -12, delay: 0.1, duration: 0.95, color: '#14b8a6' },
  { emoji: '🎈', x: -5, y: -180, rotate: 6, delay: 0.04, duration: 0.98, color: '#ef4444' },
  { emoji: '🎈', x: 105, y: -145, rotate: 16, delay: 0.11, duration: 1.0, color: '#f59e0b' },
  { emoji: '🎉', x: -60, y: -120, rotate: -22, delay: 0.06, duration: 0.9, color: '#ec4899' },
  { emoji: '🎉', x: 60, y: -125, rotate: 24, delay: 0.06, duration: 0.9, color: '#3b82f6' },
  { emoji: '✨', x: 0, y: -140, rotate: 0, delay: 0.02, duration: 0.85, color: '#f59e0b' },
];

function generateContextualPacketPrompt(convMessages: RichMessage[]): string {
  const recentTextMsgs = convMessages
    .filter((m) => !m.isRedPacket && m.mediaType !== 'voice' && !m.viewOnce && m.content.trim())
    .slice(-8);
  const lastPacketContent = [...convMessages].reverse().find((m) => m.isRedPacket)?.content;

  const combined = recentTextMsgs.map((m) => m.content.toLowerCase()).join(' ');
  const pickDifferent = (pool: string[]) => {
    const filtered = lastPacketContent ? pool.filter((p) => p !== lastPacketContent) : pool;
    const source = filtered.length > 0 ? filtered : pool;
    return source[Math.floor(Math.random() * source.length)];
  };

  if (
    /(study|exam|cat|class|lecture|library|notes|assignment|revision|test|grade)/.test(combined)
  ) {
    return pickDifferent([
      'Study break verdict: you’ve earned 10 minutes of flirting… I mean, chatting with me.',
      'Be honest — are we actually studying today or just pretending while texting?',
      'Cheeky offer: ace your next task and I owe you a serious compliment (or snack).',
      'Tiny secret: talking to you is way better than revising those notes.',
    ]);
  }
  if (/(food|eat|coffee|tea|snack|lunch|dinner|breakfast|hungry|pizza|fries|cafe)/.test(combined)) {
    return pickDifferent([
      'Important question: if I grab the snacks, do I also get your undivided attention?',
      'Cheeky thought: sharing food with you sounds dangerously fun.',
      'Plot twist: your taste in snacks might be the second cutest thing about you.',
      'Quick dare: pick our next imaginary coffee/snack spot in 3 words.',
    ]);
  }
  if (/(music|song|playlist|listen|beat|track|album|artist|vibe|sing)/.test(combined)) {
    return pickDifferent([
      'Confession: if I made a playlist for our chat, it’d be way too smooth.',
      'Drop one song that secretly matches the vibe between us right now.',
      'Cheeky theory: your music taste is probably as attractive as your banter.',
    ]);
  }
  if (/(sleep|night|tired|awake|late|bed|morning|gm|gn|dream|insomnia)/.test(combined)) {
    return pickDifferent([
      'Late-check confession: staying up to text you is definitely a risky habit.',
      'Cute reminder: don’t let me keep you up too late… unless you want to.',
      'Cheeky question: am I officially part of your morning or late-night routine now?',
    ]);
  }
  if (/(laugh|funny|joke|haha|lol|lmao|cute|smile|blush|crush|miss|flirt|date)/.test(combined)) {
    return pickDifferent([
      'Not to brag, but I’m pretty sure I just made you smile at your screen.',
      'Cheeky alert: keep bringing energy like that and I might actually blush.',
      'Okay real talk — how are we this good at banter already?',
      'Careful, you’re getting dangerously fun to talk to.',
    ]);
  }
  if (/(weekend|party|plan|movie|watch|hang|chill|meet|outside|walk|trip)/.test(combined)) {
    return pickDifferent([
      'So… when do we stop talking about plans and let me steal a bit of your time?',
      'Cheeky pitch: one chill hangout, zero awkwardness, guaranteed laughs. In?',
      'Plot twist: hanging out with me might beat every other plan you have.',
    ]);
  }

  const lastMsg = recentTextMsgs[recentTextMsgs.length - 1];
  if (lastMsg && lastMsg.content.trim().length >= 4 && lastMsg.content.trim().length <= 42) {
    const snippet = lastMsg.content.trim().replace(/["]+/g, '');
    return pickDifferent([
      `Still thinking about “${snippet}” — you definitely know how to keep this chat interesting.`,
      `Not gonna lie, “${snippet}” made me grin. Your turn to keep the vibe going.`,
      `Cute take after “${snippet}”: be honest, are you always this fun to talk to?`,
    ]);
  }

  return pickDifferent(RED_PACKET_PROMPTS);
}

export const ShadowDMsPage: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<RichConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [qrTab, setQrTab] = useState<'my-code' | 'scan'>('my-code');
  const [targetHandle, setTargetHandle] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<ProfilePreview[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<ProfilePreview | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showComposer, setShowComposer] = useState(true);
  const msgScrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrollTopRef = useRef(0);
  const [selectedTTL, setSelectedTTL] = useState<'snap' | '1h' | '24h' | '1w'>('24h');
  const [messageText, setMessageText] = useState('');
  const [messages, setMessages] = useState<Record<string, RichMessage[]>>({});
  const [replyingTo, setReplyingTo] = useState<RichMessage | null>(null);
  const [isThrowingMsg, setIsThrowingMsg] = useState(false);
  const [sendAsViewOnce, setSendAsViewOnce] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [openedPacketIds, setOpenedPacketIds] = useState<Record<string, boolean>>({});
  const [balloonBurstMsgId, setBalloonBurstMsgId] = useState<string | null>(null);

  // Notes status bar (empty by default until user posts)
  const [myNote, setMyNote] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  // Voice Note
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  // Load real conversations from Supabase so BOTH sender and recipient see the exact thread
  const loadConversations = useCallback(async () => {
    if (!isSupabaseConfigured || !profile) return;
    try {
      const { data: myMemberships } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', profile.id);

      const convIds = (myMemberships || []).map((m) => m.conversation_id);
      if (convIds.length === 0) return;

      const [{ data: convRows }, { data: allMembers }, { data: msgRows }] = await Promise.all([
        supabase
          .from('conversations')
          .select('*')
          .in('id', convIds)
          .order('updated_at', { ascending: false }),
        supabase
          .from('conversation_members')
          .select('conversation_id, user_id')
          .in('conversation_id', convIds),
        supabase
          .from('messages')
          .select('*')
          .in('conversation_id', convIds)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: true }),
      ]);

      const peerIds = (allMembers || [])
        .filter((m) => m.user_id !== profile.id)
        .map((m) => m.user_id);
      const profilesMap = await fetchProfilesMap(peerIds);

      const msgByConv: Record<string, RichMessage[]> = {};
      (msgRows || []).forEach((row) => {
        if (!msgByConv[row.conversation_id]) msgByConv[row.conversation_id] = [];
        const isMine = row.sender_id === profile.id;
        const decoded = decodeDmMeta(row.content || '');
        msgByConv[row.conversation_id].push({
          id: row.id,
          conversationId: row.conversation_id,
          senderId: row.sender_id,
          senderHandle: isMine ? profile.handle : profilesMap[row.sender_id]?.handle || 'Peer',
          content: decoded.text,
          mediaType: row.media_type,
          mediaUrl: row.media_url || undefined,
          voiceUrl: row.media_type === 'voice' ? row.media_url || undefined : undefined,
          expiresAt: row.expires_at,
          viewOnce: row.view_once,
          viewedAt: row.viewed_at,
          readAt: row.read_at,
          createdAt: row.created_at,
          isRedPacket: decoded.text.startsWith('[PACKET] '),
          packetOpened: false,
          replyTo: decoded.replyTo,
          reactions: decoded.reactions,
        });
      });

      const mappedConvs: RichConversation[] = (convRows || []).map((c) => {
        const peerMember = (allMembers || []).find(
          (m) => m.conversation_id === c.id && m.user_id !== profile.id
        );
        const peer = peerMember ? profilesMap[peerMember.user_id] : undefined;
        const convMsgs = msgByConv[c.id] || [];
        const last = convMsgs[convMsgs.length - 1];
        return {
          id: c.id,
          universityId: c.university_id,
          participantId: peer?.id || peerMember?.user_id || '',
          participantHandle: peer?.handle || 'CampusPeer',
          participantAvatar: peer?.avatarStyle || 'cyber_neko',
          lastMessage: last
            ? last.viewOnce
              ? '[View-once snap]'
              : last.content.replace(/^\[PACKET\] /, '[Mystery Packet] ')
            : undefined,
          lastMessageTime: last ? formatRelativeTime(last.createdAt) : undefined,
          unreadCount: convMsgs.filter((m) => m.senderId !== profile.id && !m.readAt).length,
          ttlDuration: c.ttl_duration,
          createdAt: c.created_at,
          isSynced: true,
        };
      });

      setMessages((prev) => ({ ...prev, ...msgByConv }));
      setConversations((prev) => {
        const localUnsynced = prev.filter(
          (p) => !p.isSynced && !mappedConvs.some((m) => m.id === p.id)
        );
        return [...mappedConvs, ...localUnsynced];
      });
    } catch {
      // keep existing UI state
    }
  }, [profile]);

  useEffect(() => {
    void triggerExpiredCleanup();
    void loadConversations();

    const pruneInterval = window.setInterval(() => {
      const now = Date.now();
      setMessages((prev) => {
        const next: Record<string, RichMessage[]> = {};
        Object.entries(prev).forEach(([cid, list]) => {
          next[cid] = list.filter((m) => new Date(m.expiresAt).getTime() > now);
        });
        return next;
      });
      void triggerExpiredCleanup();
    }, 30000);

    if (!isSupabaseConfigured || !profile) {
      return () => window.clearInterval(pruneInterval);
    }

    // Real-time two-way DM listener: receives messages and read receipts live
    const channel = supabase
      .channel(`quadanon:dms:${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        playHapticSound('dm');
        void loadConversations();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, () => {
        void loadConversations();
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'conversation_members' },
        () => void loadConversations()
      )
      .subscribe();

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadConversations();
      }
    }, 1000);

    return () => {
      window.clearInterval(pruneInterval);
      window.clearInterval(refreshInterval);
      void supabase.removeChannel(channel);
    };
  }, [profile, loadConversations]);

  // Debounced live search of real QuadAnon profiles in Supabase (shows recent users immediately)
  useEffect(() => {
    if (!isNewChatOpen) return;
    const trimmed = targetHandle.trim().replace(/^@/, '');
    setSearchError(null);
    if (!isSupabaseConfigured) {
      setUserSearchResults([]);
      setIsSearchingUsers(false);
      setSearchError(
        'Supabase env vars (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) are not configured in your .env file.'
      );
      return;
    }
    setIsSearchingUsers(true);
    const timer = window.setTimeout(() => {
      const req = trimmed
        ? searchProfilesByHandle(trimmed, profile?.id)
        : listRecentProfiles(profile?.id);
      void req.then((results) => {
        setUserSearchResults(results);
        setIsSearchingUsers(false);
      });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isNewChatOpen, targetHandle, profile?.id]);

  // Mark incoming messages as truly read in Supabase when recipient opens the chat
  const markConversationRead = useCallback(
    async (convId: string) => {
      if (!isSupabaseConfigured || !profile) return;
      const nowIso = new Date().toISOString();
      try {
        await supabase
          .from('messages')
          .update({ read_at: nowIso })
          .eq('conversation_id', convId)
          .neq('sender_id', profile.id)
          .is('read_at', null);

        setMessages((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).map((m) =>
            m.senderId !== profile.id && !m.readAt ? { ...m, readAt: nowIso } : m
          ),
        }));
      } catch {
        // RLS or network may prevent update; keep UI accurate to DB state
      }
    },
    [profile]
  );

  useEffect(() => {
    if (activeConversationId) {
      void markConversationRead(activeConversationId);
    }
  }, [activeConversationId, messages[activeConversationId || '']?.length, markConversationRead]);

  // Open or create a real 2-way Supabase conversation by @handle or QR profile
  const openOrCreateByHandle = useCallback(
    async (
      rawHandle: string,
      ttl: 'snap' | '1h' | '24h' | '1w' = '24h',
      resolved?: ProfilePreview | null
    ): Promise<boolean> => {
      const cleaned = rawHandle.trim().replace(/^@/, '');
      if (!cleaned) return false;

      // 1. Resolve recipient strictly from Supabase — NO imaginary/local users allowed
      const targetProfile = resolved ?? (await lookupProfileByHandle(cleaned));

      if (!isSupabaseConfigured || !profile) {
        showToast('Database connection required for DMs');
        return false;
      }

      if (!targetProfile) {
        const msg = `No QuadAnon user "@${cleaned}" exists in the database.`;
        setSearchError(msg);
        showToast(msg);
        return false;
      }

      if (targetProfile.id === profile.id) {
        const msg = 'You cannot start a DM with yourself.';
        setSearchError(msg);
        showToast(msg);
        return false;
      }

      // 2. Check existing conversations first
      const existing = conversations.find(
        (c) =>
          c.participantId === targetProfile.id ||
          c.participantHandle.toLowerCase() === targetProfile.handle.toLowerCase()
      );
      if (existing) {
        setActiveConversationId(existing.id);
        return true;
      }

      try {
        // Reuse existing shared conversation in Supabase if one already exists
        const { data: myConvs } = await supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', profile.id);
        const { data: peerConvs } = await supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('user_id', targetProfile.id);

        const mySet = new Set((myConvs || []).map((c) => c.conversation_id));
        const shared = (peerConvs || []).find((c) => mySet.has(c.conversation_id));

        if (shared) {
          await loadConversations();
          setActiveConversationId(shared.conversation_id);
          return true;
        }

        // 1. Preferred atomic SECURITY DEFINER RPC (bound to `supabase` so `this.rest` is preserved)
        const rpcFn = supabase.rpc.bind(supabase) as unknown as (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
        const { data: rpcConvId, error: rpcErr } = await rpcFn('create_dm_conversation', {
          target_user_id: targetProfile.id,
          p_ttl: ttl,
        });

        if (!rpcErr && typeof rpcConvId === 'string' && rpcConvId) {
          await loadConversations();
          setActiveConversationId(rpcConvId);
          return true;
        }

        // 2. Fallback direct insert (only succeeds when permissive RLS is enabled)
        const { data: createdConv, error: convErr } = await supabase
          .from('conversations')
          .insert({ university_id: targetProfile.universityId || campus.id, ttl_duration: ttl })
          .select('id, created_at')
          .single();

        if (convErr || !createdConv?.id) {
          const reason = rpcErr?.message || convErr?.message || 'RLS blocked insert';
          setSearchError(`Could not create conversation: ${reason}`);
          showToast(`Could not create conversation: ${reason}`);
          return false;
        }

        const { error: memErr } = await supabase.from('conversation_members').insert([
          { conversation_id: createdConv.id, user_id: profile.id },
          { conversation_id: createdConv.id, user_id: targetProfile.id },
        ]);
        if (memErr) {
          showToast('Could not link recipient to conversation');
          return false;
        }

        const newConv: RichConversation = {
          id: createdConv.id,
          universityId: targetProfile.universityId || campus.id,
          participantId: targetProfile.id,
          participantHandle: targetProfile.handle,
          participantAvatar: targetProfile.avatarStyle,
          unreadCount: 0,
          ttlDuration: ttl,
          createdAt: createdConv.created_at,
          isSynced: true,
        };
        setConversations((prev) => [newConv, ...prev.filter((c) => c.id !== newConv.id)]);
        setActiveConversationId(newConv.id);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSearchError(`Database error opening chat: ${msg}`);
        showToast(`Database error: ${msg}`);
        return false;
      }
    },
    [campus.id, conversations, loadConversations, profile]
  );

  // Handle ?connect=<handle> from QR codes or Nearby Spark alerts
  useEffect(() => {
    const connectHandle = searchParams.get('connect');
    if (connectHandle) {
      playHapticSound('spark');
      void openOrCreateByHandle(connectHandle);
      showToast(`Connected with @${connectHandle.replace(/^@/, '')}`);
      const next = new URLSearchParams(searchParams);
      next.delete('connect');
      next.delete('campus');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, openOrCreateByHandle]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const activeMessages = activeConversationId ? messages[activeConversationId] || [] : [];

  const appendMessage = async (newMsg: RichMessage, preview: string, viaThrow = false) => {
    if (!activeConversationId) return;
    playHapticSound(viaThrow ? 'throw' : 'dm');
    recordAction();

    const targetConv = conversations.find((c) => c.id === activeConversationId);

    // Persist directly to Supabase so recipient receives it live (or queue offline!)
    if (isSupabaseConfigured && profile && targetConv?.isSynced) {
      const baseContent = newMsg.isRedPacket ? `[PACKET] ${newMsg.content}` : newMsg.content;
      const dmPayload = {
        conversation_id: activeConversationId,
        sender_id: profile.id,
        content: encodeDmMeta(baseContent, newMsg.reactions || [], newMsg.replyTo),
        media_type: newMsg.mediaType || 'text',
        media_url: newMsg.mediaUrl || newMsg.voiceUrl || null,
        expires_at: newMsg.expiresAt,
        view_once: newMsg.viewOnce,
      };
      if (!navigator.onLine) {
        const { enqueueOfflineItem } = await import('../../lib/offlineQueue');
        enqueueOfflineItem('dm', dmPayload);
      } else {
        try {
          const { data: inserted, error } = await supabase
            .from('messages')
            .insert(dmPayload)
            .select('id')
            .maybeSingle();
          if (error) {
            const { enqueueOfflineItem } = await import('../../lib/offlineQueue');
            enqueueOfflineItem('dm', dmPayload);
          } else if (inserted?.id) {
            newMsg.id = inserted.id;
          }
        } catch {
          const { enqueueOfflineItem } = await import('../../lib/offlineQueue');
          enqueueOfflineItem('dm', dmPayload);
        }
      }
    }

    const commit = () => {
      setMessages((prev) => ({
        ...prev,
        [activeConversationId]: [
          ...(prev[activeConversationId] || []).filter((m) => m.id !== newMsg.id),
          newMsg,
        ],
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, lastMessage: preview, lastMessageTime: 'just now' }
            : c
        )
      );
      setMessageText('');
      setReplyingTo(null);
      setSendAsViewOnce(false);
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

  const dispatchMessage = (viaThrow = false) => {
    if (!messageText.trim() || !activeConversationId) return;
    const isSnap = sendAsViewOnce || activeConversation?.ttlDuration === 'snap';
    const durationMs = {
      snap: 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[activeConversation?.ttlDuration || '24h'];

    void appendMessage(
      {
        id: generateId(),
        conversationId: activeConversationId,
        senderId: profile?.id || 'anon',
        senderHandle: profile?.handle || 'CampusStudent',
        content: messageText.trim(),
        expiresAt: new Date(Date.now() + durationMs).toISOString(),
        viewOnce: isSnap,
        viewedAt: null,
        readAt: null,
        createdAt: new Date().toISOString(),
        replyTo: replyingTo
          ? { sender: replyingTo.senderHandle, text: replyingTo.content }
          : undefined,
        reactions: [],
      },
      isSnap ? '[View-once snap]' : messageText.trim(),
      viaThrow
    );
  };

  const sendIcebreakerPacket = () => {
    if (!activeConversationId) return;
    const convMsgs = messages[activeConversationId] || [];
    const prompt = generateContextualPacketPrompt(convMsgs);
    playHapticSound('spark');
    void appendMessage(
      {
        id: generateId(),
        conversationId: activeConversationId,
        senderId: profile?.id || 'anon',
        senderHandle: profile?.handle || 'CampusStudent',
        content: prompt,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        viewOnce: false,
        viewedAt: null,
        readAt: null,
        createdAt: new Date().toISOString(),
        isRedPacket: true,
        packetOpened: false,
        reactions: [],
      },
      '[Mystery Icebreaker Packet]'
    );
  };

  const startVoice = async () => {
    if (!activeConversationId) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast('Voice recording is not supported in this browser.');
      return;
    }
    setRecordSeconds(0);
    audioChunksRef.current = [];
    const startedAt = Date.now();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioMimeType();
      const mr = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const mime = mr.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        stream.getTracks().forEach((t) => t.stop());
        if (blob.size === 0) {
          showToast('No audio captured — try recording again.');
          return;
        }
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) {
            showToast('Could not encode voice note.');
            return;
          }
          void appendMessage(
            {
              id: generateId(),
              conversationId: activeConversationId,
              senderId: profile?.id || 'anon',
              senderHandle: profile?.handle || 'CampusStudent',
              content: `Voice note (${durationSec}s)`,
              mediaType: 'voice',
              mediaUrl: dataUrl,
              voiceUrl: dataUrl,
              voiceDurationSec: durationSec,
              expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              viewOnce: false,
              viewedAt: null,
              readAt: null,
              createdAt: new Date().toISOString(),
              reactions: [],
            },
            '[Voice note]'
          );
        };
        reader.readAsDataURL(blob);
      };
      mr.start(250);
      setIsRecording(true);
      playHapticSound('click');
      recordTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      showToast('Microphone permission denied — allow mic access to send voice notes.');
    }
  };

  const stopVoice = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const toggleMsgReaction = async (msgId: string, emoji: string) => {
    if (!activeConversationId) return;
    const convMsgs = messages[activeConversationId] || [];
    const target = convMsgs.find((m) => m.id === msgId);
    if (!target) return;
    // Only the recipient can react to a message
    if (profile && target.senderId === profile.id) return;

    const curr = target.reactions || [];
    const nextReactions = curr.includes(emoji) ? curr.filter((e) => e !== emoji) : [...curr, emoji];

    playHapticSound('pop');
    setOpenReactionMsgId(null);
    setMessages((prev) => ({
      ...prev,
      [activeConversationId]: (prev[activeConversationId] || []).map((m) =>
        m.id === msgId ? { ...m, reactions: nextReactions } : m
      ),
    }));

    if (isSupabaseConfigured) {
      try {
        const baseContent = target.isRedPacket ? `[PACKET] ${target.content}` : target.content;
        const encoded = encodeDmMeta(baseContent, nextReactions, target.replyTo);
        await supabase.from('messages').update({ content: encoded }).eq('id', msgId);
      } catch {
        // keep optimistic local state if update fails
      }
    }
  };

  useShakeGesture({
    enabled: Boolean(activeConversationId && messageText.trim()),
    onShake: () => dispatchMessage(true),
  });

  return (
    <div className="mx-auto flex h-[calc(100dvh-10.25rem)] min-h-[360px] max-w-4xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-lg sm:h-[calc(100dvh-11rem)]">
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

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Sidebar */}
        <aside
          aria-label="Direct message conversations"
          className={`flex w-full flex-col border-r border-[var(--border)] md:w-80 ${
            activeConversationId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] p-4">
            <div className="min-w-0">
              <h1 className="font-mono text-sm font-extrabold text-[var(--text)]">Shadow DMs</h1>
              <p className="font-mono text-[10px] text-[var(--muted)]">
                Two-way real-time · QR connect
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <IconTooltip label="QR Connect" description="Show or scan a DM QR code">
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setQrTab('my-code');
                    setIsQrOpen(true);
                  }}
                  className="flex h-8 w-8 items-center justify-center text-[var(--accent-sky)] transition-opacity hover:opacity-80"
                >
                  <QrCode size={18} />
                </button>
              </IconTooltip>
              <IconTooltip label="New Chat" description="Search & message a real user">
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setSearchError(null);
                    setSelectedProfile(null);
                    setTargetHandle('');
                    setUserSearchResults([]);
                    setIsNewChatOpen(true);
                  }}
                  className="flex h-8 w-8 items-center justify-center text-[var(--accent-emerald)] transition-opacity hover:opacity-80"
                >
                  <Plus size={20} />
                </button>
              </IconTooltip>
            </div>
          </div>

          {/* 24h Note */}
          <div className="border-b border-[var(--border)] p-3">
            {isEditingNote ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setMyNote(noteInput.trim().slice(0, 60));
                  setIsEditingNote(false);
                  playHapticSound('click');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  maxLength={60}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Write a 24h note..."
                  className="min-h-[36px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-[11px] text-[var(--text)] outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent-emerald)] px-3 font-mono text-[11px] font-bold text-white"
                >
                  Post
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNoteInput(myNote);
                  setIsEditingNote(true);
                }}
                className="flex w-full items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left text-xs"
              >
                <Sparkles size={14} className="shrink-0 text-[var(--accent-amber)]" />
                <span className="truncate font-mono text-[11px] text-[var(--text)]">
                  {myNote ? `Your Note: "${myNote}"` : 'Leave a disappearing 24h Note...'}
                </span>
              </button>
            )}
          </div>

          {/* Conversation List */}
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center space-y-3 p-6 text-center">
                <Send size={22} className="text-[var(--accent-emerald)]" />
                <p className="font-mono text-xs font-bold text-[var(--text)]">No active DMs</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQrTab('scan');
                      setIsQrOpen(true);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--accent-sky)] px-4 font-mono text-[11px] font-bold text-white"
                  >
                    <ScanLine size={13} /> Scan QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewChatOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--accent-emerald)] px-4 font-mono text-[11px] font-bold text-white"
                  >
                    <Plus size={13} /> New Chat
                  </button>
                </div>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === activeConversationId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      playHapticSound('click');
                      setActiveConversationId(conv.id);
                    }}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl p-3 text-left ${
                      isSelected
                        ? 'border border-[var(--accent-emerald)] bg-[var(--accent-emerald)]/12 font-bold'
                        : 'border border-transparent hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] font-mono text-xs font-extrabold text-white">
                      {conv.participantHandle.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 font-mono text-xs">
                        <span className="truncate font-bold text-[var(--text)]">
                          @{conv.participantHandle}
                        </span>
                        <span className="shrink-0 text-[10px] text-[var(--muted)]">
                          {conv.ttlDuration}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate font-mono text-[11px] font-normal text-[var(--muted)]">
                          {conv.lastMessage || 'Start a discreet chat...'}
                        </p>
                        {conv.unreadCount > 0 && !isSelected && (
                          <span className="inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-[var(--accent-crimson)] px-1 font-mono text-[9px] font-extrabold text-white">
                            {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Active Chat */}
        <section
          aria-label="Active conversation"
          className={`flex min-h-0 flex-1 flex-col bg-[var(--bg)] ${
            !activeConversationId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {activeConversation ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveConversationId(null)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--muted)] md:hidden"
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] font-mono text-xs font-extrabold text-white">
                    {activeConversation.participantHandle.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-mono text-xs font-extrabold text-[var(--text)]">
                      @{activeConversation.participantHandle}
                    </h2>
                    <p className="flex items-center gap-1 font-mono text-[10px] text-[var(--muted)]">
                      <Clock size={10} className="text-[var(--accent-amber)]" />
                      <span>
                        {activeConversation.isSynced ? 'Live synced' : 'Local preview'} ·{' '}
                        {activeConversation.ttlDuration}
                      </span>
                    </p>
                  </div>
                </div>

                <IconTooltip label="Send Mystery Packet" description="Send an icebreaker card">
                  <button
                    type="button"
                    onClick={sendIcebreakerPacket}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--accent-crimson)] px-3 font-mono text-[11px] font-bold text-white"
                  >
                    <Gift size={14} /> <span className="hidden sm:inline">Packet</span>
                  </button>
                </IconTooltip>
              </div>

              <div
                ref={msgScrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const top = el.scrollTop;
                  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                  const delta = top - lastScrollTopRef.current;
                  lastScrollTopRef.current = top;

                  if (distanceFromBottom <= 72) {
                    setShowComposer(true);
                  } else if (delta < -6 && distanceFromBottom > 72) {
                    // Scrolling UP through older messages -> hide composer
                    setShowComposer(false);
                  } else if (delta > 4) {
                    // Scrolling DOWN toward latest messages -> show composer immediately
                    setShowComposer(true);
                  }
                }}
                className="flex-1 space-y-3 overflow-y-auto p-4"
              >
                {activeMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center space-y-2 p-6 text-center font-mono text-xs text-[var(--muted)]">
                    <Gift size={24} className="text-[var(--accent-crimson)]" />
                    <p className="font-bold text-[var(--text)]">
                      Chat with @{activeConversation.participantHandle}
                    </p>
                    <p className="max-w-xs text-[11px]">
                      Messages deliver directly to their inbox and auto-delete when the timer ends.
                    </p>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {activeMessages.map((msg, idx) => {
                      const isMine = msg.senderId === profile?.id;
                      const displayContent = msg.content.replace(/^\[PACKET\] /, '');
                      const hasPeerReplyAfter = activeMessages
                        .slice(idx + 1)
                        .some((m) => m.senderId !== profile?.id);
                      const readMs = msg.readAt ? new Date(msg.readAt).getTime() : 0;
                      const isGhosted =
                        isMine &&
                        Boolean(msg.readAt) &&
                        !hasPeerReplyAfter &&
                        Date.now() - readMs >= 2 * 60 * 60 * 1000;
                      const isSeen = isMine && Boolean(msg.readAt) && !isGhosted;
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 12, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          drag="x"
                          dragConstraints={{ left: 0, right: 0 }}
                          dragElastic={{ left: isMine ? 0.45 : 0.08, right: isMine ? 0.08 : 0.45 }}
                          dragMomentum={false}
                          onDragEnd={(_, info) => {
                            if (Math.abs(info.offset.x) >= 48) {
                              playHapticSound('pop');
                              setReplyingTo(msg);
                            }
                          }}
                          className={`group flex touch-pan-y flex-col ${
                            isMine ? 'items-end' : 'items-start'
                          }`}
                        >
                          {msg.replyTo && (
                            <div className="mb-1 max-w-[80%] rounded-lg border-l-2 border-[var(--accent-emerald)] bg-[var(--surface-2)] px-2.5 py-1 text-[10px] text-[var(--muted)]">
                              <span className="font-bold text-[var(--text)]">
                                @{msg.replyTo.sender}:
                              </span>{' '}
                              <span className="line-clamp-2">{msg.replyTo.text}</span>
                            </div>
                          )}

                          <div
                            className={`relative max-w-[85%] ${
                              msg.reactions && msg.reactions.length > 0 ? 'mb-2.5' : ''
                            }`}
                          >
                            {msg.isRedPacket ? (
                              (() => {
                                const isOpened = Boolean(
                                  msg.packetOpened || openedPacketIds[msg.id]
                                );
                                const isBursting = balloonBurstMsgId === msg.id;
                                return (
                                  <div className="relative">
                                    <AnimatePresence>
                                      {isBursting && (
                                        <div
                                          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
                                          aria-hidden="true"
                                        >
                                          {BALLOON_PARTICLES.map((b, idx) => (
                                            <motion.span
                                              key={idx}
                                              initial={{
                                                opacity: 0,
                                                scale: 0.4,
                                                x: 0,
                                                y: 40,
                                                rotate: 0,
                                              }}
                                              animate={{
                                                opacity: [0, 1, 1, 0],
                                                scale: [0.5, 1.25, 1.05, 0.9],
                                                x: b.x,
                                                y: b.y,
                                                rotate: b.rotate,
                                              }}
                                              exit={{ opacity: 0 }}
                                              transition={{
                                                duration: b.duration,
                                                delay: b.delay,
                                                ease: 'easeOut',
                                              }}
                                              className="absolute text-3xl sm:text-4xl"
                                              style={{ color: b.color }}
                                            >
                                              {b.emoji}
                                            </motion.span>
                                          ))}
                                        </div>
                                      )}
                                    </AnimatePresence>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isOpened || isBursting) return;
                                        playHapticSound('spark');
                                        setBalloonBurstMsgId(msg.id);
                                        window.setTimeout(() => {
                                          setOpenedPacketIds((prev) => ({
                                            ...prev,
                                            [msg.id]: true,
                                          }));
                                          setMessages((prev) => ({
                                            ...prev,
                                            [activeConversationId]: (
                                              prev[activeConversationId] || []
                                            ).map((m) =>
                                              m.id === msg.id ? { ...m, packetOpened: true } : m
                                            ),
                                          }));
                                        }, 380);
                                        window.setTimeout(() => {
                                          setBalloonBurstMsgId((curr) =>
                                            curr === msg.id ? null : curr
                                          );
                                        }, 1500);
                                      }}
                                      className={`w-full rounded-2xl p-4 text-left shadow-md transition-transform ${
                                        isOpened
                                          ? 'border border-[var(--accent-crimson)] bg-[var(--surface)] text-[var(--text)]'
                                          : 'bg-[var(--accent-crimson)] text-white active:scale-95'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 font-mono text-xs font-extrabold">
                                        <Gift size={16} />
                                        {isOpened
                                          ? 'Mystery Packet Opened!'
                                          : isBursting
                                            ? 'Popping...'
                                            : 'Mystery Packet · Tap to Open'}
                                      </div>
                                      {isOpened && (
                                        <motion.p
                                          initial={{ opacity: 0, y: 6, scale: 0.97 }}
                                          animate={{ opacity: 1, y: 0, scale: 1 }}
                                          transition={{ duration: 0.28 }}
                                          className="mt-2 text-xs leading-relaxed"
                                        >
                                          {displayContent}
                                        </motion.p>
                                      )}
                                    </button>
                                  </div>
                                );
                              })()
                            ) : msg.viewOnce && !msg.viewedAt ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  playHapticSound('snap');
                                  const viewedAt = new Date().toISOString();
                                  if (isSupabaseConfigured && activeConversation.isSynced) {
                                    await supabase
                                      .from('messages')
                                      .update({ viewed_at: viewedAt })
                                      .eq('id', msg.id);
                                  }
                                  setMessages((prev) => ({
                                    ...prev,
                                    [activeConversationId]: (prev[activeConversationId] || []).map(
                                      (m) => (m.id === msg.id ? { ...m, viewedAt } : m)
                                    ),
                                  }));
                                }}
                                className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent-amber)] px-4 py-2.5 font-mono text-xs font-extrabold text-neutral-950"
                              >
                                <Eye size={14} /> Tap to View-Once Snap
                              </button>
                            ) : msg.mediaType === 'voice' ? (
                              <div
                                className={`flex max-w-[260px] flex-col gap-1.5 rounded-2xl px-3 py-2.5 ${
                                  isMine
                                    ? 'bg-[var(--accent-teal)] text-white'
                                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
                                  <span>Voice Note</span>
                                  {msg.voiceDurationSec ? (
                                    <span>0:{String(msg.voiceDurationSec).padStart(2, '0')}</span>
                                  ) : null}
                                </div>
                                {msg.voiceUrl || msg.mediaUrl ? (
                                  <audio
                                    src={msg.voiceUrl || msg.mediaUrl}
                                    controls
                                    preload="metadata"
                                    className="h-8 w-full min-w-[200px]"
                                  />
                                ) : (
                                  <span className="font-mono text-[10px] opacity-80">
                                    Audio unavailable
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div
                                className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-sm ${
                                  isMine
                                    ? 'rounded-br-sm bg-[var(--accent-teal)] font-semibold text-white'
                                    : 'rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                                }`}
                              >
                                {displayContent}
                              </div>
                            )}

                            {msg.reactions && msg.reactions.length > 0 && (
                              <div
                                className={`absolute -bottom-2.5 z-10 flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 shadow-sm ${
                                  isMine ? 'left-2' : 'right-2'
                                }`}
                              >
                                {msg.reactions.map((e) =>
                                  isMine ? (
                                    <span key={e} className="text-[11px] leading-none">
                                      {e}
                                    </span>
                                  ) : (
                                    <button
                                      key={e}
                                      type="button"
                                      onClick={() => void toggleMsgReaction(msg.id, e)}
                                      className="text-[11px] leading-none transition-transform hover:scale-125"
                                      title="Toggle reaction"
                                    >
                                      {e}
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </div>

                          <div className="mt-1 flex flex-nowrap items-center gap-2 font-mono text-[10px] text-[var(--muted)]">
                            <span>{formatRelativeTime(msg.createdAt)}</span>
                            {isMine && isGhosted && (
                              <span
                                className="inline-flex shrink-0 items-center gap-0.5 font-bold text-[var(--accent-crimson)]"
                                title={`Opened ${formatRelativeTime(msg.readAt!)} with no reply`}
                              >
                                <Ghost size={11} /> Ghosted
                              </span>
                            )}
                            {isMine && isSeen && (
                              <span
                                className="inline-flex shrink-0 items-center gap-0.5 font-bold text-[var(--accent-emerald)]"
                                title={`Opened ${formatRelativeTime(msg.readAt!)}`}
                              >
                                <CheckCheck size={12} /> Seen
                              </span>
                            )}
                            {isMine && !msg.readAt && (
                              <span
                                className="inline-flex shrink-0 items-center gap-0.5 text-[var(--muted)]"
                                title="Delivered to recipient's inbox"
                              >
                                <CheckCheck size={12} /> Delivered
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setReplyingTo(msg)}
                              className="inline-flex shrink-0 items-center gap-0.5 hover:text-[var(--text)]"
                            >
                              <Reply size={11} /> Reply
                            </button>
                            {!isMine && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenReactionMsgId((prev) =>
                                      prev === msg.id ? null : msg.id
                                    )
                                  }
                                  className="inline-flex shrink-0 items-center gap-0.5 hover:text-[var(--text)]"
                                  aria-label="React to message"
                                >
                                  <Smile size={12} />
                                </button>
                                <div
                                  className={`${
                                    openReactionMsgId === msg.id
                                      ? 'flex'
                                      : 'hidden sm:group-hover:flex'
                                  } items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 shadow-sm`}
                                >
                                  {QUICK_REACTIONS.map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => void toggleMsgReaction(msg.id, emoji)}
                                      className="text-xs transition-transform hover:scale-125"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                )}
              </div>

              {replyingTo && (
                <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs">
                  <span className="truncate font-mono text-[11px] text-[var(--muted)]">
                    Replying to @{replyingTo.senderHandle}: {replyingTo.content}
                  </span>
                  <button type="button" onClick={() => setReplyingTo(null)}>
                    <X size={14} className="text-[var(--muted)]" />
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setShowComposer(true);
                  dispatchMessage(false);
                }}
                className={`flex shrink-0 items-center gap-1.5 border-t border-[var(--border)] bg-[var(--surface)] transition-all duration-200 ${
                  showComposer
                    ? 'max-h-24 translate-y-0 p-2.5 opacity-100 sm:p-3'
                    : 'pointer-events-none max-h-0 translate-y-4 overflow-hidden border-t-0 p-0 opacity-0'
                } ${isThrowingMsg ? 'animate-throw-out' : ''}`}
              >
                <IconTooltip
                  label={sendAsViewOnce ? 'View-Once ON' : 'Normal DM'}
                  description="Toggle view-once snap"
                  position="top"
                >
                  <button
                    type="button"
                    onClick={() => setSendAsViewOnce(!sendAsViewOnce)}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      sendAsViewOnce
                        ? 'border-[var(--accent-amber)] bg-[var(--accent-amber)] text-neutral-950'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                    }`}
                  >
                    {sendAsViewOnce ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </IconTooltip>

                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder={
                    isRecording
                      ? `Recording 0:${String(recordSeconds).padStart(2, '0')}...`
                      : `Message @${activeConversation.participantHandle}...`
                  }
                  className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] outline-none"
                />

                <IconTooltip
                  label={isRecording ? 'Stop & Send' : 'Voice Note'}
                  description="Send a voice DM"
                  position="top"
                >
                  <button
                    type="button"
                    onClick={isRecording ? stopVoice : startVoice}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
                      isRecording
                        ? 'bg-[var(--accent-crimson)] animate-pulse'
                        : 'bg-[var(--accent-blue)]'
                    }`}
                  >
                    {isRecording ? <Square size={15} fill="currentColor" /> : <Mic size={16} />}
                  </button>
                </IconTooltip>

                <IconTooltip
                  label="Throw DM"
                  description="Shake or tap to throw-send"
                  position="top"
                >
                  <button
                    type="button"
                    disabled={!messageText.trim()}
                    onClick={() => dispatchMessage(true)}
                    className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-amber)] bg-[var(--accent-amber)]/15 text-[var(--accent-amber)] disabled:opacity-40 sm:flex"
                  >
                    <Smartphone size={16} />
                  </button>
                </IconTooltip>

                <button
                  type="submit"
                  disabled={!messageText.trim()}
                  className="flex h-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-emerald)] px-3.5 font-mono text-xs font-extrabold text-white disabled:opacity-40"
                >
                  <Send size={14} />
                </button>
              </form>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center space-y-3 p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-sky)] text-white shadow-sm">
                <MessageSquare size={26} />
              </div>
              <h2 className="font-mono text-sm font-extrabold text-[var(--text)]">
                Your Private Campus Inbox
              </h2>
              <p className="max-w-xs text-xs text-[var(--muted)]">
                Scan a friend&apos;s QR code to view their profile and message them directly in real
                time.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQrTab('my-code');
                  setIsQrOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-sky)] px-5 py-2 font-mono text-xs font-bold text-white"
              >
                <QrCode size={16} /> Show My QR Code
              </button>
            </div>
          )}
        </section>
      </div>

      {/* New Chat Modal — Real DB Users Only */}
      <Modal
        isOpen={isNewChatOpen}
        onClose={() => setIsNewChatOpen(false)}
        title="Start Shadow DM"
        description="Search and select a real QuadAnon user from the database."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedProfile) {
              setSearchError('Select an existing QuadAnon user from the search list.');
              return;
            }
            const ok = await openOrCreateByHandle(
              selectedProfile.handle,
              selectedTTL,
              selectedProfile
            );
            if (ok) {
              setIsNewChatOpen(false);
              setTargetHandle('');
              setSelectedProfile(null);
              setUserSearchResults([]);
              setSearchError(null);
            }
          }}
          className="space-y-3"
        >
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              type="text"
              value={targetHandle}
              onChange={(e) => {
                setTargetHandle(e.target.value);
                setSelectedProfile(null);
                setSearchError(null);
              }}
              placeholder="Search username (e.g. Cyber...)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2 pl-9 pr-9 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-emerald)]"
            />
            {isSearchingUsers && (
              <Loader2
                size={14}
                className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-[var(--muted)]"
              />
            )}
          </div>

          <div className="max-h-44 space-y-1 overflow-y-auto">
            {targetHandle.trim() && !isSearchingUsers && userSearchResults.length === 0 && (
              <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 font-mono text-[11px] text-[var(--muted)]">
                No QuadAnon user found matching &ldquo;{targetHandle.trim()}&rdquo;.
              </p>
            )}
            {userSearchResults.map((u) => {
              const isPicked = selectedProfile?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setSelectedProfile(u);
                    setTargetHandle(u.handle);
                    setSearchError(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    isPicked
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)]/12'
                      : 'border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--accent-emerald)]/50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-emerald)] font-mono text-[11px] font-extrabold text-white">
                      {u.handle.slice(0, 1).toUpperCase()}
                    </div>
                    <span className="truncate font-mono text-xs font-bold text-[var(--text)]">
                      @{u.handle}
                    </span>
                  </div>
                  {isPicked && (
                    <UserCheck size={15} className="shrink-0 text-[var(--accent-emerald)]" />
                  )}
                </button>
              );
            })}
          </div>

          {searchError && (
            <p className="font-mono text-[11px] font-bold text-[var(--accent-crimson)]">
              {searchError}
            </p>
          )}

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'snap', label: 'Snap' },
              { id: '1h', label: '1h' },
              { id: '24h', label: '24h' },
              { id: '1w', label: '1w' },
            ].map((ttl) => (
              <button
                key={ttl.id}
                type="button"
                onClick={() => setSelectedTTL(ttl.id as 'snap' | '1h' | '24h' | '1w')}
                className={`min-h-[34px] rounded-lg border font-mono text-[11px] font-bold ${
                  selectedTTL === ttl.id
                    ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                }`}
              >
                {ttl.label}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsNewChatOpen(false)}
              className="min-h-[36px] rounded-xl px-3 font-mono text-xs text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedProfile}
              className="min-h-[36px] rounded-full bg-[var(--accent-emerald)] px-4 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              Open Chat
            </button>
          </div>
        </form>
      </Modal>

      <QRConnectModal
        isOpen={isQrOpen}
        onClose={() => setIsQrOpen(false)}
        initialTab={qrTab}
        onConnectHandle={(scannedHandle, resolvedProfile) => {
          void openOrCreateByHandle(scannedHandle, '24h', resolvedProfile);
          showToast(`Opened chat with @${scannedHandle}`);
        }}
      />
    </div>
  );
};
