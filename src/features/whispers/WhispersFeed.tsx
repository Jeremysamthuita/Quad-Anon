import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { WhisperReel, ReactionType } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { ReactionBar } from '../../components/ReactionBar';
import { StreakBadge } from '../../components/StreakBadge';
import { IconTooltip } from '../../components/IconTooltip';
import { useStreak } from '../../hooks/useStreak';
import { useShakeGesture } from '../../hooks/useShakeGesture';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { safeStorage } from '../../lib/storage';
import { ensureProfileSynced, fetchProfilesMap, triggerExpiredCleanup } from '../../lib/profiles';
import { enqueueOfflineItem } from '../../lib/offlineQueue';
import { StorySongPlayer } from '../../components/StorySongPlayer';
import { SongSearchPicker, SelectedSong } from '../../components/SongSearchPicker';
import { encodeSongInCaption, parseSongFromCaption } from '../../utils/storyMusic';
import {
  VOICE_EFFECTS,
  VoiceEffectId,
  applyVoiceEffect,
  pickSupportedAudioMimeType,
} from '../../utils/voiceEffects';
import { formatRelativeTime, formatExpiresIn, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  Film,
  Plus,
  MessageCircle,
  Clock,
  Send,
  Smartphone,
  Share2,
  Check,
  Eye,
  EyeOff,
  Flame,
  Shield,
  Globe,
  Mic,
  Square,
  Play,
  Pause,
  X,
  ChevronLeft,
  ChevronRight,
  Heart,
  Music2,
  Volume2,
  Pencil,
  Trash2,
  VolumeX,
} from 'lucide-react';

interface ExtendedWhisper extends WhisperReel {
  audience: 'campus' | 'close_circle';
  viewOnce?: boolean;
  revealed?: boolean;
  format: 'photo' | 'voice' | 'note';
  destination: 'whisper' | 'story';
  voiceDurationSec?: number;
  voiceUrl?: string;
  voiceEffect?: VoiceEffectId;
  bgColor?: string;
  replies: { id: string; handle: string; text: string; createdAt: string }[];
}

const SOLID_BACKDROPS = [
  { id: 'coral', class: 'bg-[#F97316]', label: 'Coral' },
  { id: 'blue', class: 'bg-[#2563EB]', label: 'Cobalt' },
  { id: 'emerald', class: 'bg-[#059669]', label: 'Emerald' },
  { id: 'amber', class: 'bg-[#D97706]', label: 'Amber' },
  { id: 'crimson', class: 'bg-[#DC2626]', label: 'Crimson' },
  { id: 'slate', class: 'bg-[#1E293B]', label: 'Obsidian' },
];

export const WhispersFeed: React.FC = () => {
  const { profile, campus } = useAuth();
  const { recordAction } = useStreak();
  const [whispers, setWhispers] = useState<ExtendedWhisper[]>(() => {
    const cached = safeStorage.getItem<ExtendedWhisper[]>('quadanon.whispers_cache', []);
    const now = Date.now();
    return Array.isArray(cached) ? cached.filter((w) => new Date(w.expiresAt).getTime() > now) : [];
  });
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'close_circle'>('all');
  const [campusScope, setCampusScope] = useState<'all' | 'my_campus'>('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'whisper' | 'story'>('whisper');

  // Keep active non-expired whispers & stories cached locally across refreshes
  useEffect(() => {
    const now = Date.now();
    const alive = whispers.filter((w) => new Date(w.expiresAt).getTime() > now);
    safeStorage.setItem('quadanon.whispers_cache', alive);
  }, [whispers]);

  // Composer state (everything starts clean/unmarked by default)
  const [whisperFormat, setWhisperFormat] = useState<'photo' | 'note' | 'voice'>('note');
  const [caption, setCaption] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [audience, setAudience] = useState<'campus' | 'close_circle'>('campus');
  const [viewOnce, setViewOnce] = useState(false);
  const [selectedBackdrop, setSelectedBackdrop] = useState(SOLID_BACKDROPS[0].class);
  const [selectedDuration, setSelectedDuration] = useState<'snap' | '1h' | '24h' | '1w'>('24h');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string>('');
  const [mediaKind, setMediaKind] = useState<'image' | 'video'>('image');
  const [isThrowing, setIsThrowing] = useState(false);

  const handleMediaFileSelect = (file: File | undefined) => {
    if (!file) return;
    const isVid = file.type.startsWith('video/');
    if (file.size > 10 * 1024 * 1024) {
      showToast('File is too large (max 10 MB for cross-device sharing).');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setMediaKind(isVid ? 'video' : 'image');
        setMediaPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceBlobUrl, setVoiceBlobUrl] = useState<string | null>(null);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffectId>('clean');
  const [isPreviewingVoice, setIsPreviewingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const audioElemRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (previewAudioRef.current) {
      applyVoiceEffect(previewAudioRef.current, voiceEffect);
    }
  }, [voiceEffect, voiceBlobUrl]);

  // Internet song attachment state (IG / WhatsApp-style search picker)
  const [selectedSong, setSelectedSong] = useState<SelectedSong | null>(null);

  // Story Viewer
  const [storyIndex, setStoryIndex] = useState<number | null>(null);
  const [storyPaused, setStoryPaused] = useState(false);
  const storyVoiceRef = useRef<HTMLAudioElement | null>(null);
  const storyVideoRef = useRef<HTMLVideoElement | null>(null);
  const [storyProgress, setStoryProgress] = useState(0);
  const [storyReplyText, setStoryReplyText] = useState('');
  const [storyMuted, setStoryMuted] = useState(false);

  // Double-tap heart burst
  const [burstWhisperId, setBurstWhisperId] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);

  const [activeCommentsWhisperId, setActiveCommentsWhisperId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [throwToast, setThrowToast] = useState<string | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Delete for me / everyone & Edit state
  const [hiddenWhisperIds, setHiddenWhisperIds] = useState<string[]>(() =>
    safeStorage.getItem<string[]>('quadanon.hidden_whispers', [])
  );
  const [editingWhisper, setEditingWhisper] = useState<ExtendedWhisper | null>(null);
  const [editCaptionText, setEditCaptionText] = useState('');
  const [deleteTargetWhisper, setDeleteTargetWhisper] = useState<ExtendedWhisper | null>(null);

  useEffect(() => {
    safeStorage.setItem('quadanon.hidden_whispers', hiddenWhisperIds);
  }, [hiddenWhisperIds]);

  const showToast = (msg: string) => {
    setThrowToast(msg);
    window.setTimeout(() => setThrowToast(null), 2200);
  };

  // Load ALL active Whispers & Stories across all campuses from Supabase
  const loadWhispers = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const nowIso = new Date().toISOString();
      const { data: rows, error } = await supabase
        .from('whispers')
        .select('*')
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(80);

      if (error || !rows) return;

      const authorIds = rows.map((r) => r.author_id);
      const profilesMap = await fetchProfilesMap(authorIds);
      const whisperIds = rows.map((r) => r.id);

      const reactionsMap: Record<string, Record<ReactionType, number>> = {};
      const myReactionMap: Record<string, ReactionType | null> = {};
      const repliesMap: Record<string, ExtendedWhisper['replies']> = {};

      if (whisperIds.length > 0) {
        const [{ data: rxRows }, { data: cmtRows }] = await Promise.all([
          supabase
            .from('whisper_reactions')
            .select('whisper_id, user_id, reaction')
            .in('whisper_id', whisperIds),
          supabase
            .from('whisper_comments')
            .select('id, whisper_id, author_id, content, created_at')
            .in('whisper_id', whisperIds)
            .order('created_at', { ascending: true }),
        ]);

        const extraIds = (cmtRows || []).map((c) => c.author_id);
        const allProfiles = { ...profilesMap, ...(await fetchProfilesMap(extraIds)) };

        (rxRows || []).forEach((rx) => {
          if (!reactionsMap[rx.whisper_id]) {
            reactionsMap[rx.whisper_id] = { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 };
          }
          reactionsMap[rx.whisper_id][rx.reaction] =
            (reactionsMap[rx.whisper_id][rx.reaction] || 0) + 1;
          if (profile && rx.user_id === profile.id) {
            myReactionMap[rx.whisper_id] = rx.reaction;
          }
        });

        (cmtRows || []).forEach((c) => {
          if (!repliesMap[c.whisper_id]) repliesMap[c.whisper_id] = [];
          repliesMap[c.whisper_id].push({
            id: c.id,
            handle: allProfiles[c.author_id]?.handle || 'Student',
            text: c.content,
            createdAt: c.created_at,
          });
        });
      }

      const mapped: ExtendedWhisper[] = rows.map((r) => {
        const tags = Array.isArray(r.tags) ? r.tags : [];
        const isClose = tags.includes('close_circle');
        const isSnap = tags.includes('view_once');
        const isNote = tags.includes('note_card');
        const isVoice = tags.includes('voice_drop');
        const isStory = tags.includes('story_drop')
          ? true
          : tags.includes('whisper_drop')
            ? false
            : !isNote && !isVoice;
        const fxTag = tags.find((t) => t.startsWith('fx:'));
        const parsedEffect = (fxTag ? fxTag.slice(3) : 'clean') as VoiceEffectId;
        const voiceUrl = isVoice ? r.media_url || undefined : undefined;
        return {
          id: r.id,
          universityId: r.university_id,
          universityName: campus.name,
          authorId: r.author_id,
          authorHandle: profilesMap[r.author_id]?.handle || 'CampusStudent',
          authorAvatar: profilesMap[r.author_id]?.avatarStyle || 'phantom_ghostling',
          caption: r.caption,
          mediaUrl: isVoice ? '' : r.media_url,
          mediaType: r.media_type,
          tags: tags.filter(
            (t) =>
              !t.startsWith('fx:') &&
              ![
                'close_circle',
                'view_once',
                'note_card',
                'voice_drop',
                'story_drop',
                'whisper_drop',
              ].includes(t)
          ),
          expiresAt: r.expires_at,
          createdAt: r.created_at,
          reactions: reactionsMap[r.id] || { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 },
          userReaction: myReactionMap[r.id] ?? null,
          commentsCount: (repliesMap[r.id] || []).length || r.comments_count || 0,
          viewsCount: 1,
          audience: isClose ? 'close_circle' : 'campus',
          viewOnce: isSnap,
          revealed: !isSnap,
          format: isVoice ? 'voice' : isNote ? 'note' : 'photo',
          destination: isStory ? 'story' : 'whisper',
          voiceUrl,
          voiceEffect: parsedEffect,
          bgColor: SOLID_BACKDROPS[0].class,
          replies: repliesMap[r.id] || [],
        };
      });

      setWhispers(mapped);
    } catch {
      // keep current state
    }
  }, [campus.id, campus.name, profile]);

  useEffect(() => {
    void triggerExpiredCleanup();
    void loadWhispers();

    // Auto-prune expired whispers from UI every 30s
    const pruneInterval = window.setInterval(() => {
      const now = Date.now();
      setWhispers((prev) => prev.filter((w) => new Date(w.expiresAt).getTime() > now));
      void triggerExpiredCleanup();
    }, 30000);

    // Live 1-second auto-refresh so new whispers & stories appear without manual reload
    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadWhispers();
      }
    }, 1000);

    if (!isSupabaseConfigured) {
      return () => {
        window.clearInterval(pruneInterval);
        window.clearInterval(refreshInterval);
      };
    }

    // Live cross-user Realtime sync for Whispers & Stories across all campuses
    const channel = supabase
      .channel('quadanon:whispers:global')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whispers' },
        () => void loadWhispers()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whisper_reactions' },
        () => void loadWhispers()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whisper_comments' },
        () => void loadWhispers()
      )
      .on('broadcast', { event: 'refresh' }, () => void loadWhispers())
      .subscribe();

    return () => {
      window.clearInterval(pruneInterval);
      window.clearInterval(refreshInterval);
      void supabase.removeChannel(channel);
    };
  }, [campus.id, loadWhispers]);

  const baseFiltered = whispers.filter((w) => {
    if (hiddenWhisperIds.includes(w.id)) return false;
    if (campusScope === 'my_campus' && w.universityId !== campus.id) return false;
    if (audienceFilter === 'close_circle' && w.audience !== 'close_circle') return false;
    return true;
  });
  // Strictly route by the user's explicit choice: Share as Story vs Share as Whisper
  const storyItems = baseFiltered.filter((w) => w.destination === 'story');
  const visibleWhispers = baseFiltered.filter((w) => w.destination === 'whisper');

  // Reset progress & pause whenever moving to a different story
  useEffect(() => {
    setStoryProgress(0);
    setStoryPaused(false);
  }, [storyIndex]);

  // Pause/resume story voice note & video when story is paused/held
  useEffect(() => {
    const el = storyVoiceRef.current;
    if (el) {
      if (storyPaused) el.pause();
      else if (storyIndex !== null) el.play().catch(() => {});
    }
    const vid = storyVideoRef.current;
    if (vid) {
      if (storyPaused) vid.pause();
      else if (storyIndex !== null) vid.play().catch(() => {});
    }
  }, [storyPaused, storyIndex]);

  // Story auto-advance (max 30 seconds, matching attached song clip duration if present)
  useEffect(() => {
    if (storyIndex === null || storyPaused) {
      return;
    }
    const current = storyItems[storyIndex];
    const songClip = current ? parseSongFromCaption(current.caption).song?.durationSec : undefined;
    const durationSec = Math.max(5, Math.min(30, songClip || 15));
    const stepMs = 100;
    const increment = 100 / ((durationSec * 1000) / stepMs);

    const interval = window.setInterval(() => {
      setStoryProgress((prev) => {
        if (prev + increment >= 100) {
          if (storyIndex < storyItems.length - 1) {
            setStoryIndex(storyIndex + 1);
            return 0;
          }
          setStoryIndex(null);
          return 0;
        }
        return prev + increment;
      });
    }, stepMs);
    return () => window.clearInterval(interval);
  }, [storyIndex, storyPaused, storyItems.length]);

  const startVoiceRecording = async () => {
    setVoiceBlobUrl(null);
    setRecordSeconds(0);
    audioChunksRef.current = [];
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast('Microphone recording is not supported on this browser.');
      return;
    }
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
        if (blob.size > 0) {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              setVoiceBlobUrl(reader.result);
            }
          };
          reader.readAsDataURL(blob);
        } else {
          showToast('No audio captured — please try recording again.');
        }
      };
      // Use a 250ms timeslice so chunks flush reliably across Chrome, Edge & Safari
      mr.start(250);
      setIsRecording(true);
      playHapticSound('click');
      recordTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      showToast('Microphone permission denied — allow mic access to record voice.');
    }
  };

  const stopVoiceRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    playHapticSound('pop');
  };

  const togglePlayVoice = (w: ExtendedWhisper) => {
    if (playingVoiceId === w.id) {
      audioElemRef.current?.pause();
      setPlayingVoiceId(null);
      return;
    }
    playHapticSound('click');
    setPlayingVoiceId(w.id);
    if (w.voiceUrl) {
      const audio = new Audio(w.voiceUrl);
      applyVoiceEffect(audio, w.voiceEffect || 'clean');
      audioElemRef.current = audio;
      audio.onended = () => setPlayingVoiceId(null);
      audio.play().catch(() => {
        window.setTimeout(() => setPlayingVoiceId(null), (w.voiceDurationSec || 4) * 1000);
      });
    } else {
      window.setTimeout(() => setPlayingVoiceId(null), Math.max(2, w.voiceDurationSec || 4) * 1000);
    }
  };

  const handleToggleReaction = async (whisperId: string, reactionType: ReactionType) => {
    const targetWhisper = whispers.find((w) => w.id === whisperId);
    const prevReaction: ReactionType | null = targetWhisper?.userReaction ?? null;
    playHapticSound('vote');
    recordAction();
    setWhispers((prev) =>
      prev.map((w) => {
        if (w.id !== whisperId) return w;
        const nextReactions = { ...w.reactions };
        let nextUserReaction: ReactionType | null = null;
        if (prevReaction === reactionType) {
          nextReactions[reactionType] = Math.max(0, (nextReactions[reactionType] || 1) - 1);
        } else {
          if (prevReaction)
            nextReactions[prevReaction] = Math.max(0, (nextReactions[prevReaction] || 1) - 1);
          nextReactions[reactionType] = (nextReactions[reactionType] || 0) + 1;
          nextUserReaction = reactionType;
        }
        return { ...w, reactions: nextReactions, userReaction: nextUserReaction };
      })
    );

    if (isSupabaseConfigured && profile) {
      try {
        await supabase
          .from('whisper_reactions')
          .delete()
          .eq('whisper_id', whisperId)
          .eq('user_id', profile.id);
        if (prevReaction !== reactionType) {
          await supabase.from('whisper_reactions').insert({
            whisper_id: whisperId,
            user_id: profile.id,
            reaction: reactionType,
          });
        }
      } catch {
        // optimistic UI stays intact
      }
    }
  };

  const handleDoubleTap = (whisperId: string) => {
    const now = Date.now();
    const prev = lastTapRef.current;
    lastTapRef.current = { id: whisperId, time: now };
    if (prev && prev.id === whisperId && now - prev.time < 320) {
      setBurstWhisperId(whisperId);
      void handleToggleReaction(whisperId, 'fire');
      window.setTimeout(() => setBurstWhisperId(null), 650);
    }
  };

  const publishWhisper = async (viaThrow = false) => {
    if (whisperFormat !== 'voice' && !caption.trim()) return;
    if (whisperFormat === 'voice' && recordSeconds === 0 && !caption.trim()) return;

    playHapticSound(viaThrow ? 'throw' : 'whisper');
    recordAction();

    const durationMs = {
      snap: 60 * 1000,
      '1h': 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '1w': 7 * 24 * 60 * 60 * 1000,
    }[selectedDuration];

    const userTags = tagInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const isVideoUpload =
      whisperFormat !== 'voice' && mediaKind === 'video' && Boolean(mediaPreviewUrl);
    const dbTags = [
      ...userTags,
      ...(audience === 'close_circle' ? ['close_circle'] : []),
      ...(viewOnce ? ['view_once'] : []),
      ...(composerMode === 'story' ? ['story_drop'] : ['whisper_drop']),
      ...(whisperFormat === 'note' ? ['note_card'] : []),
      ...(whisperFormat === 'voice' ? ['voice_drop', `fx:${voiceEffect}`] : []),
      ...(isVideoUpload ? ['video_drop'] : []),
    ];

    const expiresAt = new Date(Date.now() + durationMs).toISOString();
    // Never fabricate an imaginary portrait URL when user did not pick a photo
    const mediaUrl =
      whisperFormat === 'voice' ? voiceBlobUrl || mediaPreviewUrl || '' : mediaPreviewUrl || '';
    const baseCaption = caption.trim() || (whisperFormat === 'voice' ? 'Voice Whisper' : '');
    const finalCaption = encodeSongInCaption(baseCaption, selectedSong);

    const dbPayload = {
      university_id: campus.id,
      author_id: profile?.id || '',
      caption: finalCaption,
      media_url: mediaUrl,
      media_type: (isVideoUpload ? 'video' : 'image') as 'video' | 'image',
      tags: dbTags,
      expires_at: expiresAt,
    };

    // Persist to Supabase so ALL QuadAnon users receive it (auto-syncing profile FK first!)
    let createdId = generateId();
    let dbErrorMsg: string | null = null;
    if (isSupabaseConfigured && profile) {
      if (!navigator.onLine) {
        enqueueOfflineItem('whisper', dbPayload);
      } else {
        try {
          const synced = await ensureProfileSynced({
            id: profile.id,
            universityId: campus.id,
            handle: profile.handle,
            avatarStyle: profile.avatarStyle,
            shortCode: campus.shortCode,
          });
          if (synced.error) {
            dbErrorMsg = synced.error;
          } else {
            dbPayload.author_id = synced.userId;
            dbPayload.university_id = synced.universityId;
            const { data: inserted, error } = await supabase
              .from('whispers')
              .insert(dbPayload)
              .select('id')
              .maybeSingle();
            if (error) {
              dbErrorMsg = error.message;
            } else {
              if (inserted?.id) createdId = inserted.id;
              void supabase.channel(`quadanon:whispers:${synced.universityId}`).send({
                type: 'broadcast',
                event: 'refresh',
                payload: {},
              });
            }
          }
        } catch (err) {
          dbErrorMsg = err instanceof Error ? err.message : 'Network error';
          enqueueOfflineItem('whisper', dbPayload);
        }
      }
    }

    // Default clean unmarked state: 0 reactions, userReaction: null
    const newWhisper: ExtendedWhisper = {
      id: createdId,
      universityId: campus.id,
      universityName: campus.name,
      authorId: profile?.id || 'anon',
      authorHandle: profile?.handle || 'CampusStudent',
      authorAvatar: profile?.avatarStyle || 'phantom_ghostling',
      caption: finalCaption,
      mediaUrl,
      mediaType: 'image',
      tags: userTags.length > 0 ? userTags : ['campus'],
      expiresAt,
      createdAt: new Date().toISOString(),
      reactions: { fire: 0, skull: 0, cap: 0, clown: 0, fax: 0 },
      userReaction: null,
      commentsCount: 0,
      viewsCount: 1,
      audience,
      viewOnce,
      revealed: !viewOnce,
      format: whisperFormat,
      destination: composerMode,
      voiceDurationSec: recordSeconds || 5,
      voiceUrl: voiceBlobUrl || undefined,
      voiceEffect,
      bgColor: selectedBackdrop,
      replies: [],
    };

    const finalize = () => {
      setWhispers((prev) => [newWhisper, ...prev.filter((w) => w.id !== newWhisper.id)]);
      setCaption('');
      setTagInput('');
      setMediaPreviewUrl('');
      setVoiceBlobUrl(null);
      setRecordSeconds(0);
      setVoiceEffect('clean');
      setSelectedSong(null);
      setViewOnce(false);
      setAudience('campus');
      setIsThrowing(false);
      setIsCreateOpen(false);
      if (dbErrorMsg) {
        showToast(`Saved locally — DB error: ${dbErrorMsg}`);
      } else {
        showToast(
          !navigator.onLine
            ? 'Saved offline — will sync automatically!'
            : viaThrow
              ? 'Whisper thrown to all campus users!'
              : 'Shared with campus!'
        );
      }
    };

    if (viaThrow) {
      setIsThrowing(true);
      window.setTimeout(finalize, 360);
    } else {
      finalize();
    }
  };

  const handleShareWhisper = async (whisper: ExtendedWhisper) => {
    playHapticSound('whisper');
    const text = `"${whisper.caption}" — @${whisper.authorHandle} on QuadAnon`;
    try {
      if (navigator.share) await navigator.share({ title: 'QuadAnon Whisper', text });
      else await navigator.clipboard.writeText(text);
      setSharedId(whisper.id);
      window.setTimeout(() => setSharedId(null), 1800);
      showToast('Whisper shared!');
    } catch {
      // dismissed
    }
  };

  const handleDeleteWhisperForMe = (id: string) => {
    const target = whispers.find((w) => w.id === id);
    if (!profile || !target || target.authorId !== profile.id) return;
    playHapticSound('click');
    setHiddenWhisperIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setDeleteTargetWhisper(null);
    if (activeStory?.id === id) setStoryIndex(null);
    showToast('Hidden for you');
  };

  const handleDeleteWhisperForEveryone = async (whisper: ExtendedWhisper) => {
    if (!profile || whisper.authorId !== profile.id) return;
    playHapticSound('click');
    setWhispers((prev) => prev.filter((w) => w.id !== whisper.id));
    setDeleteTargetWhisper(null);
    if (activeStory?.id === whisper.id) setStoryIndex(null);
    if (isSupabaseConfigured) {
      try {
        await supabase.from('whispers').delete().eq('id', whisper.id).eq('author_id', profile.id);
      } catch {
        // ignore transient delete error
      }
    }
    showToast('Deleted for everyone');
  };

  const handleSaveWhisperEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !editingWhisper ||
      !profile ||
      editingWhisper.authorId !== profile.id ||
      !editCaptionText.trim()
    ) {
      return;
    }
    playHapticSound('send');
    const parsed = parseSongFromCaption(editingWhisper.caption);
    const updatedCaption = encodeSongInCaption(editCaptionText.trim(), parsed.song);
    const targetId = editingWhisper.id;
    setWhispers((prev) =>
      prev.map((w) => (w.id === targetId ? { ...w, caption: updatedCaption } : w))
    );
    setEditingWhisper(null);
    setEditCaptionText('');
    if (isSupabaseConfigured && profile) {
      try {
        await supabase
          .from('whispers')
          .update({ caption: updatedCaption })
          .eq('id', targetId)
          .eq('author_id', profile.id);
      } catch {
        // keep optimistic edit
      }
    }
    showToast('Updated!');
  };

  useShakeGesture({
    enabled: isCreateOpen,
    onShake: () => {
      const canShare =
        whisperFormat === 'voice'
          ? recordSeconds > 0 || Boolean(voiceBlobUrl) || Boolean(caption.trim())
          : Boolean(caption.trim() || mediaPreviewUrl);
      if (canShare) {
        void publishWhisper(true);
      }
    },
  });

  const handleAddComment = async (whisperId: string, textValue: string) => {
    const clean = textValue.trim();
    if (!clean) return;
    playHapticSound('whisper');
    recordAction();

    if (isSupabaseConfigured && profile) {
      await supabase.from('whisper_comments').insert({
        whisper_id: whisperId,
        author_id: profile.id,
        content: clean,
      });
    }

    setWhispers((prev) =>
      prev.map((w) =>
        w.id === whisperId
          ? {
              ...w,
              commentsCount: w.commentsCount + 1,
              replies: [
                ...w.replies,
                {
                  id: generateId(),
                  handle: profile?.handle || 'CampusStudent',
                  text: clean,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : w
      )
    );
  };

  const activeCommentsWhisper = whispers.find((w) => w.id === activeCommentsWhisperId);
  const activeStory = storyIndex !== null ? storyItems[storyIndex] : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <AnimatePresence>
        {throwToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.92 }}
            className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full bg-[var(--accent-coral)] px-5 py-2.5 font-mono text-xs font-extrabold text-white shadow-lg"
          >
            {throwToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header — compact mobile-friendly layout */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:rounded-3xl sm:p-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-coral)] text-white shadow-sm sm:h-10 sm:w-10">
            <Film className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-mono text-sm font-extrabold text-[var(--text)] sm:text-base">
              Stories &amp; Whispers
            </h1>
            <p className="truncate font-mono text-[10px] text-[var(--muted)] sm:text-[11px]">
              24h media · Anonymous notes
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <IconTooltip label="Post Story" description="24h photo, video, or audio with music">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                playHapticSound('click');
                setComposerMode('story');
                setWhisperFormat('photo');
                setIsCreateOpen(true);
              }}
              className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-[var(--accent-coral)] bg-transparent px-3 font-mono text-[11px] font-extrabold text-[var(--accent-coral)] sm:h-9 sm:px-4 sm:text-xs"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Story</span>
            </motion.button>
          </IconTooltip>
          <IconTooltip label="Drop Whisper" description="Anonymous text note or voice whisper">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                playHapticSound('click');
                setComposerMode('whisper');
                setWhisperFormat('note');
                setIsCreateOpen(true);
              }}
              className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[var(--accent-coral)] px-3 font-mono text-[11px] font-extrabold text-white shadow-sm sm:h-9 sm:px-4 sm:text-xs"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Whisper</span>
            </motion.button>
          </IconTooltip>
        </div>
      </motion.div>

      {/* Stories Ring Strip (24h Video / Audio / Photo Media) */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-sm sm:rounded-3xl sm:p-3">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="truncate font-mono text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent-coral)]">
            Stories · 24h Media
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--muted)]">
            Tap to view
          </span>
        </div>
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setComposerMode('story');
              setWhisperFormat('photo');
              setIsCreateOpen(true);
            }}
            className="flex w-[60px] shrink-0 flex-col items-center gap-1 text-center"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-[var(--accent-coral)] bg-[var(--accent-coral)]/10 text-[var(--accent-coral)]">
              <Plus size={22} strokeWidth={2.5} />
            </div>
            <span className="truncate font-mono text-[10px] font-bold text-[var(--text)]">
              Your Drop
            </span>
          </button>

          {storyItems.map((w, idx) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                playHapticSound('pop');
                setStoryIndex(idx);
              }}
              className="flex w-[68px] shrink-0 flex-col items-center gap-1.5 text-center"
            >
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-full p-0.5 ${
                  w.audience === 'close_circle'
                    ? 'bg-[var(--accent-emerald)]'
                    : 'bg-[var(--accent-coral)]'
                }`}
              >
                <div className="flex h-full w-full items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--surface-2)] font-mono text-sm font-extrabold text-[var(--text)]">
                  {w.authorHandle.slice(0, 1).toUpperCase()}
                </div>
              </div>
              <span className="w-full truncate font-mono text-[10px] font-semibold text-[var(--muted)]">
                @{w.authorHandle}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Audience Filter + Campus Filter + Streak */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            className="inline-flex items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm"
          >
            {[
              { id: 'all', label: 'Public', icon: Globe, color: 'bg-[var(--accent-coral)]' },
              {
                id: 'close_circle',
                label: 'Close Circle',
                icon: Shield,
                color: 'bg-[var(--accent-emerald)]',
              },
            ].map(({ id, label, icon: Icon, color }) => {
              const active = audienceFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    playHapticSound('click');
                    setAudienceFilter(id as 'all' | 'close_circle');
                  }}
                  className={`relative inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1 font-mono text-[11px] font-bold transition-colors ${
                    active ? 'text-white' : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="whisper-audience-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className={`absolute inset-0 rounded-xl ${color}`}
                    />
                  )}
                  <Icon size={12} className="relative z-10" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setCampusScope((prev) => (prev === 'all' ? 'my_campus' : 'all'));
            }}
            className={`inline-flex min-h-[34px] shrink-0 items-center rounded-full border px-3 font-mono text-[11px] font-bold whitespace-nowrap transition-colors ${
              campusScope === 'my_campus'
                ? 'border-[var(--accent-coral)] bg-[var(--accent-coral)] text-white'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
            }`}
          >
            {campusScope === 'my_campus' ? `${campus.shortCode} Only` : 'All Campuses'}
          </button>
        </div>
        <StreakBadge variant="pill" />
      </div>

      {/* Feed */}
      {visibleWhispers.length === 0 ? (
        <EmptyState
          icon={<Film className="h-6 w-6 text-[var(--accent-coral)]" aria-hidden="true" />}
          title="No active whispers yet"
          description="Every Whisper you share appears live for all QuadAnon users and deletes automatically when its timer ends."
          actionLabel="Drop a Whisper"
          onAction={() => {
            setComposerMode('whisper');
            setWhisperFormat('note');
            setIsCreateOpen(true);
          }}
        />
      ) : (
        <div className="space-y-5">
          <AnimatePresence initial={false}>
            {visibleWhispers.map((whisper) => (
              <motion.article
                layout
                key={whisper.id}
                initial={{ opacity: 0, y: 22, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-md"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 font-mono text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-bold text-[var(--text)]">
                      @{whisper.authorHandle}
                    </span>
                    {whisper.audience === 'close_circle' && (
                      <span className="shrink-0 rounded-md bg-[var(--accent-emerald)] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                        CLOSE
                      </span>
                    )}
                    {whisper.viewOnce && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[var(--accent-amber)] px-1.5 py-0.5 text-[9px] font-extrabold text-neutral-950">
                        <Flame size={9} /> 1X
                      </span>
                    )}
                    <span className="shrink-0 text-[var(--muted)]">
                      · {formatRelativeTime(whisper.createdAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {profile && whisper.authorId === profile.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWhisper(whisper);
                            setEditCaptionText(parseSongFromCaption(whisper.caption).cleanCaption);
                          }}
                          aria-label="Edit whisper"
                          className="inline-flex h-7 w-7 items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetWhisper(whisper)}
                          aria-label="Delete whisper"
                          className="inline-flex h-7 w-7 items-center justify-center text-[var(--muted)] hover:text-[var(--accent-crimson)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                    <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-coral)]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-coral)]">
                      <Clock className="h-3 w-3" />
                      <span>{formatExpiresIn(whisper.expiresAt)}</span>
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => handleDoubleTap(whisper.id)}
                  className="relative cursor-pointer select-none"
                >
                  {whisper.viewOnce && !whisper.revealed ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playHapticSound('snap');
                        setWhispers((prev) =>
                          prev.map((item) =>
                            item.id === whisper.id ? { ...item, revealed: true } : item
                          )
                        );
                      }}
                      className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 bg-[var(--surface-2)] text-[var(--text)]"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-amber)] text-neutral-950">
                        <Eye size={22} />
                      </div>
                      <span className="font-mono text-xs font-extrabold">Tap to Reveal Snap</span>
                    </button>
                  ) : whisper.format === 'note' ? (
                    <div
                      className={`flex min-h-[200px] items-center justify-center p-8 text-center text-white ${
                        whisper.bgColor || 'bg-[#F97316]'
                      }`}
                    >
                      <p className="text-xl font-black leading-snug sm:text-2xl">
                        {parseSongFromCaption(whisper.caption).cleanCaption}
                      </p>
                    </div>
                  ) : whisper.format === 'voice' ? (
                    <div className="flex flex-col gap-3 bg-[var(--surface-2)] p-4 sm:p-5">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePlayVoice(whisper);
                          }}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-coral)] text-white shadow-md"
                        >
                          {playingVoiceId === whisper.id ? (
                            <Pause size={18} fill="currentColor" />
                          ) : (
                            <Play size={18} fill="currentColor" className="ml-0.5" />
                          )}
                        </button>
                        <div className="flex-1 space-y-1.5">
                          <div className="flex h-6 items-center gap-1">
                            {[35, 65, 95, 55, 80, 45, 100, 60, 75, 40, 85, 50].map((h, i) => (
                              <span
                                key={i}
                                style={{ height: `${h}%` }}
                                className="w-1.5 rounded-full bg-[var(--accent-coral)]"
                              />
                            ))}
                          </div>
                          <div className="font-mono text-[10px] font-bold text-[var(--muted)]">
                            Voice Whisper · 0:
                            {String(whisper.voiceDurationSec || 5).padStart(2, '0')}
                          </div>
                        </div>
                      </div>
                      {whisper.voiceUrl && (
                        <audio
                          key={whisper.id}
                          src={whisper.voiceUrl}
                          autoPlay
                          controls
                          preload="metadata"
                          onLoadedMetadata={(e) =>
                            applyVoiceEffect(e.currentTarget, whisper.voiceEffect || 'clean')
                          }
                          onPlay={(e) =>
                            applyVoiceEffect(e.currentTarget, whisper.voiceEffect || 'clean')
                          }
                          className="h-9 w-full"
                        />
                      )}
                    </div>
                  ) : whisper.mediaType === 'video' ||
                    whisper.mediaUrl?.startsWith('data:video/') ? (
                    <div className="relative overflow-hidden bg-neutral-950">
                      <video
                        src={whisper.mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="max-h-[420px] w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="relative aspect-[16/10] overflow-hidden bg-neutral-950">
                      <img
                        src={whisper.mediaUrl}
                        alt={whisper.caption}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={(event) => {
                          const image = event.currentTarget;
                          if (image.dataset.fallbackApplied) return;
                          image.dataset.fallbackApplied = '1';
                          image.src = '/icon.svg';
                        }}
                      />
                    </div>
                  )}

                  <AnimatePresence>
                    {burstWhisperId === whisper.id && (
                      <motion.div
                        initial={{ scale: 0.3, opacity: 0 }}
                        animate={{ scale: 1.25, opacity: 1 }}
                        exit={{ scale: 1.6, opacity: 0 }}
                        className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      >
                        <div className="rounded-full bg-[var(--accent-coral)] p-4 text-white shadow-xl">
                          <Heart size={36} fill="currentColor" />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="space-y-3 p-4 sm:p-5">
                  {(() => {
                    const parsed = parseSongFromCaption(whisper.caption);
                    return (
                      <>
                        {whisper.format !== 'note' && parsed.cleanCaption && (
                          <p className="text-sm leading-relaxed text-[var(--text)]">
                            {parsed.cleanCaption}
                          </p>
                        )}
                        {parsed.song && <StorySongPlayer song={parsed.song} />}
                      </>
                    );
                  })()}

                  <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto border-t border-[var(--border)] pt-2.5">
                    <ReactionBar
                      reactions={whisper.reactions}
                      userReaction={whisper.userReaction}
                      onToggle={(type) => void handleToggleReaction(whisper.id, type)}
                    />
                    <div className="flex shrink-0 flex-nowrap items-center gap-2">
                      <IconTooltip label="Replies" description="View or add replies" position="top">
                        <button
                          type="button"
                          onClick={() => setActiveCommentsWhisperId(whisper.id)}
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-full p-1 font-mono text-[11px] font-semibold text-[var(--muted)] transition-colors hover:text-[var(--accent-blue)]"
                        >
                          <MessageCircle size={15} className="text-[var(--accent-blue)]" />
                          <span>{whisper.commentsCount}</span>
                        </button>
                      </IconTooltip>
                      <IconTooltip
                        label="Throw / Share"
                        description="Share or shake phone"
                        position="top"
                      >
                        <button
                          type="button"
                          onClick={() => void handleShareWhisper(whisper)}
                          aria-label="Share whisper"
                          className="inline-flex shrink-0 items-center justify-center rounded-full p-1 text-[var(--muted)] transition-colors hover:text-[var(--text)]"
                        >
                          {sharedId === whisper.id ? (
                            <Check size={15} className="text-[var(--accent-emerald)]" />
                          ) : (
                            <Share2 size={15} />
                          )}
                        </button>
                      </IconTooltip>
                    </div>
                  </div>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      <AnimatePresence>
        {activeStory &&
          storyIndex !== null &&
          (() => {
            const parsedStory = parseSongFromCaption(activeStory.caption);
            return (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white"
              >
                <div className="flex gap-1.5 px-3 pt-3">
                  {storyItems.map((w, i) => (
                    <div key={w.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                      <div
                        className="h-full bg-white transition-[width] duration-100"
                        style={{
                          width:
                            i < storyIndex ? '100%' : i === storyIndex ? `${storyProgress}%` : '0%',
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-xs font-bold">
                      @{activeStory.authorHandle}
                    </span>
                    <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white/80">
                      Story
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {profile && activeStory.authorId === profile.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setStoryPaused(true);
                            setEditingWhisper(activeStory);
                            setEditCaptionText(parsedStory.cleanCaption);
                          }}
                          aria-label="Edit story"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStoryPaused(true);
                            setDeleteTargetWhisper(activeStory);
                          }}
                          aria-label="Delete story"
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-[var(--accent-crimson)]"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setStoryPaused((p) => !p)}
                      aria-label={storyPaused ? 'Resume story' : 'Pause story'}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                    >
                      {storyPaused ? <Play size={15} fill="currentColor" /> : <Pause size={15} />}
                    </button>
                    {parsedStory.song && (
                      <button
                        type="button"
                        onClick={() => setStoryMuted((m) => !m)}
                        aria-label={storyMuted ? 'Unmute story song' : 'Mute story song'}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                      >
                        {storyMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStoryPaused(false);
                        setStoryIndex(null);
                      }}
                      aria-label="Close story viewer"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
                <div className="relative flex flex-1 items-center justify-center overflow-y-auto px-4">
                  <button
                    type="button"
                    onClick={() => setStoryIndex(Math.max(0, storyIndex - 1))}
                    aria-label="Previous story"
                    className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <div
                    onPointerDown={() => setStoryPaused(true)}
                    onPointerUp={() => setStoryPaused(false)}
                    onPointerLeave={() => setStoryPaused(false)}
                    onPointerCancel={() => setStoryPaused(false)}
                    className="w-full max-w-md select-none space-y-3 overflow-hidden rounded-3xl bg-neutral-900 pb-4"
                  >
                    {activeStory.mediaUrl &&
                      (activeStory.mediaType === 'video' ||
                      activeStory.mediaUrl.startsWith('data:video/') ? (
                        <video
                          ref={storyVideoRef}
                          key={activeStory.id}
                          src={activeStory.mediaUrl}
                          autoPlay
                          controls
                          playsInline
                          muted={storyMuted}
                          className="max-h-[54vh] w-full bg-black object-contain"
                        />
                      ) : (
                        <img
                          src={activeStory.mediaUrl}
                          alt={parsedStory.cleanCaption || 'Story media'}
                          className="max-h-[54vh] w-full object-cover"
                        />
                      ))}
                    {activeStory.voiceUrl && (
                      <div className="px-4 pt-3">
                        <audio
                          ref={storyVoiceRef}
                          key={activeStory.id}
                          src={activeStory.voiceUrl}
                          autoPlay
                          controls
                          muted={storyMuted}
                          onLoadedMetadata={(e) =>
                            applyVoiceEffect(e.currentTarget, activeStory.voiceEffect || 'clean')
                          }
                          onPlay={(e) =>
                            applyVoiceEffect(e.currentTarget, activeStory.voiceEffect || 'clean')
                          }
                          className="h-9 w-full"
                        />
                      </div>
                    )}
                    {parsedStory.cleanCaption && (
                      <div className="px-4 pt-2 text-center text-sm font-semibold text-white">
                        {parsedStory.cleanCaption}
                      </div>
                    )}
                    {parsedStory.song && (
                      <div className="px-4">
                        <StorySongPlayer
                          key={activeStory.id}
                          song={parsedStory.song}
                          autoPlay
                          muted={storyMuted}
                          paused={storyPaused}
                          onToggleMute={() => setStoryMuted((m) => !m)}
                          darkOverlay
                        />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      storyIndex < storyItems.length - 1
                        ? setStoryIndex(storyIndex + 1)
                        : setStoryIndex(null)
                    }
                    aria-label="Next story"
                    className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/50"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!storyReplyText.trim()) return;
                    void handleAddComment(activeStory.id, storyReplyText);
                    setStoryReplyText('');
                    showToast('Reply sent!');
                  }}
                  className="safe-bottom mx-auto flex w-full max-w-md gap-2 p-4"
                >
                  <input
                    type="text"
                    value={storyReplyText}
                    onChange={(e) => setStoryReplyText(e.target.value)}
                    placeholder="Reply to story..."
                    className="min-h-[44px] flex-1 rounded-full border border-white/25 bg-white/10 px-4 font-mono text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-coral)] text-white"
                  >
                    <Send size={16} />
                  </button>
                </form>
              </motion.div>
            );
          })()}
      </AnimatePresence>

      {/* SEPARATE SHARE BOX: Post a Story (24h media + Music) vs Drop a Whisper (Note or Audio + optional photo/text) */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title={composerMode === 'whisper' ? 'Drop a Whisper' : 'Post a Story'}
        description={
          composerMode === 'whisper'
            ? 'Anonymous text note or voice confession (picture and text are optional for voice).'
            : '24h photo, video, or audio story with optional cropped song (max 30s).'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void publishWhisper(false);
          }}
          className={`space-y-3 ${isThrowing ? 'animate-throw-out' : ''}`}
        >
          {/* Explicit Destination Chooser — works for text, photo, video, audio & voice */}
          <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Where should this be shared?
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setComposerMode('whisper')}
                className={`min-h-[36px] rounded-lg font-mono text-xs font-extrabold transition-colors ${
                  composerMode === 'whisper'
                    ? 'bg-[var(--accent-coral)] text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                Share as Whisper
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('story')}
                className={`min-h-[36px] rounded-lg font-mono text-xs font-extrabold transition-colors ${
                  composerMode === 'story'
                    ? 'bg-[var(--accent-blue)] text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                Share as Story
              </button>
            </div>
          </div>

          {composerMode === 'whisper' ? (
            /* ── WHISPER SHARE BOX (Text Note | Photo / Video | Audio / Voice) ── */
            <>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
                {[
                  { id: 'note', label: 'Text Note' },
                  { id: 'photo', label: 'Photo / Video' },
                  { id: 'voice', label: 'Audio / Voice' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWhisperFormat(f.id as 'note' | 'photo' | 'voice')}
                    className={`min-h-[34px] rounded-lg font-mono text-[11px] font-bold whitespace-nowrap ${
                      whisperFormat === f.id
                        ? 'bg-[var(--accent-coral)] text-white'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {whisperFormat === 'photo' ? (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      handleMediaFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-2 font-mono text-xs text-[var(--muted)]"
                  >
                    {mediaPreviewUrl
                      ? `${mediaKind === 'video' ? 'Video' : 'Photo'} selected — tap to change`
                      : 'Pick a photo or video from device'}
                  </button>
                  {mediaPreviewUrl &&
                    (mediaKind === 'video' ? (
                      <video
                        src={mediaPreviewUrl}
                        controls
                        playsInline
                        className="max-h-48 w-full rounded-xl bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={mediaPreviewUrl}
                        alt="Selected preview"
                        className="max-h-48 w-full rounded-xl object-cover"
                      />
                    ))}
                </div>
              ) : whisperFormat === 'note' ? (
                <div>
                  <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Card Color
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SOLID_BACKDROPS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBackdrop(b.class)}
                        aria-label={`Use ${b.label} card background`}
                        className={`h-7 w-7 rounded-full ${b.class} ${
                          selectedBackdrop === b.class
                            ? 'ring-2 ring-offset-2 ring-[var(--text)]'
                            : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text)]">
                      {isRecording
                        ? `Recording 0:${String(recordSeconds).padStart(2, '0')}`
                        : voiceBlobUrl
                          ? `Recorded 0:${String(recordSeconds || 1).padStart(2, '0')} — preview below`
                          : 'Tap mic to record'}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {voiceBlobUrl && !isRecording && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceBlobUrl(null);
                            setRecordSeconds(0);
                            setIsPreviewingVoice(false);
                          }}
                          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[10px] font-bold text-[var(--muted)]"
                        >
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                        aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${
                          isRecording
                            ? 'bg-[var(--accent-crimson)] animate-pulse'
                            : 'bg-[var(--accent-coral)]'
                        }`}
                      >
                        {isRecording ? <Square size={15} fill="currentColor" /> : <Mic size={17} />}
                      </button>
                    </div>
                  </div>

                  {/* Native HTML5 Audio Preview Player (works reliably across all browsers) */}
                  {voiceBlobUrl && !isRecording && (
                    <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2">
                      <audio
                        ref={previewAudioRef}
                        controls
                        preload="metadata"
                        src={voiceBlobUrl}
                        onLoadedMetadata={(e) => applyVoiceEffect(e.currentTarget, voiceEffect)}
                        onPlay={(e) => applyVoiceEffect(e.currentTarget, voiceEffect)}
                        className="h-9 w-full"
                      />
                      <p className="font-mono text-[10px] text-[var(--muted)]">
                        Active effect:{' '}
                        <span className="font-bold text-[var(--accent-coral)]">
                          {VOICE_EFFECTS.find((ef) => ef.id === voiceEffect)?.label || 'Clean'}
                        </span>
                      </p>
                    </div>
                  )}

                  <div>
                    <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Anonymous Voice Effect
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {VOICE_EFFECTS.map((ef) => (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => setVoiceEffect(ef.id)}
                          className={`rounded-lg px-2 py-1 font-mono text-[10px] font-bold whitespace-nowrap ${
                            voiceEffect === ef.id
                              ? 'bg-[var(--accent-coral)] text-white'
                              : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {ef.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Optional photo/video for voice whisper */}
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) => {
                        handleMediaFileSelect(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[34px] w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-1.5 font-mono text-[11px] text-[var(--muted)]"
                    >
                      {mediaPreviewUrl
                        ? `Optional ${mediaKind} attached — tap to change`
                        : 'Optional: Attach a picture or video'}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ── STORY SHARE BOX (Photo / Video / Audio + Music Search ONLY) ── */
            <>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
                {[
                  { id: 'photo', label: 'Photo / Video' },
                  { id: 'voice', label: 'Audio / Voice' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWhisperFormat(f.id as 'photo' | 'voice')}
                    className={`min-h-[34px] rounded-lg font-mono text-xs font-bold whitespace-nowrap ${
                      whisperFormat === f.id
                        ? 'bg-[var(--accent-coral)] text-white'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {whisperFormat === 'photo' && (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      handleMediaFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-2 font-mono text-xs text-[var(--muted)]"
                  >
                    {mediaPreviewUrl
                      ? `${mediaKind === 'video' ? 'Video' : 'Photo'} selected — tap to change`
                      : 'Pick a photo or video from device'}
                  </button>
                  {mediaPreviewUrl &&
                    (mediaKind === 'video' ? (
                      <video
                        src={mediaPreviewUrl}
                        controls
                        playsInline
                        className="max-h-48 w-full rounded-xl bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={mediaPreviewUrl}
                        alt="Selected preview"
                        className="max-h-48 w-full rounded-xl object-cover"
                      />
                    ))}
                </div>
              )}

              {whisperFormat === 'voice' && (
                <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text)]">
                      {isRecording
                        ? `Recording 0:${String(recordSeconds).padStart(2, '0')}`
                        : voiceBlobUrl
                          ? `Recorded 0:${String(recordSeconds || 1).padStart(2, '0')} — preview below`
                          : 'Tap mic to record'}
                    </span>
                    <button
                      type="button"
                      onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                      aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${
                        isRecording
                          ? 'bg-[var(--accent-crimson)] animate-pulse'
                          : 'bg-[var(--accent-coral)]'
                      }`}
                    >
                      {isRecording ? <Square size={16} fill="currentColor" /> : <Mic size={18} />}
                    </button>
                  </div>
                  {voiceBlobUrl && !isRecording && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isPreviewingVoice) {
                          audioElemRef.current?.pause();
                          setIsPreviewingVoice(false);
                          return;
                        }
                        const audio = new Audio(voiceBlobUrl);
                        applyVoiceEffect(audio, voiceEffect);
                        audioElemRef.current = audio;
                        setIsPreviewingVoice(true);
                        audio.onended = () => setIsPreviewingVoice(false);
                        audio.play().catch(() => setIsPreviewingVoice(false));
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-emerald)] px-3 py-2 font-mono text-xs font-bold text-white"
                    >
                      {isPreviewingVoice ? (
                        <>
                          <Pause size={14} fill="currentColor" /> Stop Preview
                        </>
                      ) : (
                        <>
                          <Play size={14} fill="currentColor" /> Preview Audio (
                          {VOICE_EFFECTS.find((ef) => ef.id === voiceEffect)?.label || 'Clean'})
                        </>
                      )}
                    </button>
                  )}
                  <div>
                    <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Anonymous Voice Effect
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {VOICE_EFFECTS.map((ef) => (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => setVoiceEffect(ef.id)}
                          className={`rounded-lg px-2 py-1 font-mono text-[10px] font-bold whitespace-nowrap ${
                            voiceEffect === ef.id
                              ? 'bg-[var(--accent-coral)] text-white'
                              : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                          }`}
                        >
                          {ef.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* IG / WhatsApp-style Internet Song Search & 30s Crop Picker */}
              <SongSearchPicker selectedSong={selectedSong} onSelect={setSelectedSong} />
            </>
          )}

          <textarea
            rows={3}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={
              whisperFormat === 'voice'
                ? 'Optional message to go with your audio...'
                : "What's happening on campus right now?"
            }
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none"
            required={whisperFormat !== 'voice'}
          />

          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            placeholder="Tags (comma separated)"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)] outline-none"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAudience(audience === 'campus' ? 'close_circle' : 'campus')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 font-mono text-xs font-bold ${
                audience === 'close_circle'
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {audience === 'close_circle' ? <Shield size={13} /> : <Globe size={13} />}
              {audience === 'close_circle' ? 'Close Circle' : 'Campus Public'}
            </button>
            <button
              type="button"
              onClick={() => setViewOnce(!viewOnce)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 font-mono text-xs font-bold ${
                viewOnce
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber)] text-neutral-950'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
              }`}
            >
              {viewOnce ? <EyeOff size={13} /> : <Eye size={13} />}
              {viewOnce ? 'View-Once ON' : 'Normal View'}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[
              { id: 'snap', label: '1m' },
              { id: '1h', label: '1h' },
              { id: '24h', label: '24h' },
              { id: '1w', label: '1w' },
            ].map((dur) => (
              <button
                key={dur.id}
                type="button"
                onClick={() => setSelectedDuration(dur.id as 'snap' | '1h' | '24h' | '1w')}
                className={`min-h-[38px] rounded-xl border font-mono text-xs font-bold ${
                  selectedDuration === dur.id
                    ? 'border-[var(--accent-coral)] bg-[var(--accent-coral)] text-white'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                }`}
              >
                {dur.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--muted)]">
              <Smartphone size={13} className="text-[var(--accent-coral)]" />
              Shake phone to share
            </span>
            <button
              type="submit"
              disabled={whisperFormat !== 'voice' && !caption.trim()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-coral)] px-5 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              <Send size={14} /> Share Live
            </button>
          </div>
        </form>
      </Modal>

      {/* Replies Modal */}
      <Modal
        isOpen={!!activeCommentsWhisperId}
        onClose={() => setActiveCommentsWhisperId(null)}
        title="Whisper Replies"
        description="Live pseudonymous discussion."
      >
        <div className="space-y-3">
          {activeCommentsWhisper && activeCommentsWhisper.replies.length > 0 ? (
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {activeCommentsWhisper.replies.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2.5 text-xs"
                >
                  <div className="font-mono text-[10px] font-bold text-[var(--muted)]">
                    @{r.handle} · {formatRelativeTime(r.createdAt)}
                  </div>
                  <p className="mt-1 text-[var(--text)]">{r.text}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)]">No replies yet.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!activeCommentsWhisperId || !commentText.trim()) return;
              void handleAddComment(activeCommentsWhisperId, commentText);
              setCommentText('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Reply pseudonymously..."
              className="min-h-[42px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs text-[var(--text)] outline-none"
            />
            <button
              type="submit"
              disabled={!commentText.trim()}
              className="min-h-[42px] rounded-full bg-[var(--accent-coral)] px-4 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              Reply
            </button>
          </form>
        </div>
      </Modal>

      {/* Edit Whisper / Story Modal */}
      <Modal
        isOpen={!!editingWhisper}
        onClose={() => {
          setEditingWhisper(null);
          setEditCaptionText('');
        }}
        title={editingWhisper?.destination === 'story' ? 'Edit Story' : 'Edit Whisper'}
        description="Updates live for all QuadAnon users."
      >
        <form onSubmit={(e) => void handleSaveWhisperEdit(e)} className="space-y-3">
          <textarea
            rows={3}
            value={editCaptionText}
            onChange={(e) => setEditCaptionText(e.target.value)}
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] outline-none"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingWhisper(null);
                setEditCaptionText('');
              }}
              className="min-h-[38px] rounded-xl px-4 font-mono text-xs text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!editCaptionText.trim()}
              className="min-h-[38px] rounded-full bg-[var(--accent-coral)] px-5 font-mono text-xs font-extrabold text-white disabled:opacity-40"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Whisper / Story Modal */}
      <Modal
        isOpen={!!deleteTargetWhisper}
        onClose={() => setDeleteTargetWhisper(null)}
        title={deleteTargetWhisper?.destination === 'story' ? 'Delete Story' : 'Delete Whisper'}
        description="Choose whether to hide this only on your device or remove it for everyone."
      >
        <div className="space-y-2.5">
          {deleteTargetWhisper && (
            <button
              type="button"
              onClick={() => handleDeleteWhisperForMe(deleteTargetWhisper.id)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 font-mono text-xs font-bold text-[var(--text)] hover:bg-[var(--border)]/40"
            >
              Delete for me
            </button>
          )}
          {deleteTargetWhisper && profile && deleteTargetWhisper.authorId === profile.id && (
            <button
              type="button"
              onClick={() => void handleDeleteWhisperForEveryone(deleteTargetWhisper)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-crimson)] px-4 font-mono text-xs font-extrabold text-white"
            >
              Delete for everyone
            </button>
          )}
          <button
            type="button"
            onClick={() => setDeleteTargetWhisper(null)}
            className="flex min-h-[38px] w-full items-center justify-center rounded-xl font-mono text-xs text-[var(--muted)]"
          >
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
};
