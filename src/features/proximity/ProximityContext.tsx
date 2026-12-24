import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { safeStorage } from '../../lib/storage';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { playHapticSound } from '../../utils/sound';

const PROX_ENABLED_KEY = 'quadanon.proximityEnabled';
const PROX_MESSAGE_KEY = 'quadanon.proximityMessage';
const DEFAULT_MESSAGE =
  "Hey! Looks like our phones stayed close for 30 seconds — that's kinda cute. Wanna get to know each other?";

export const HOLD_SECONDS_REQUIRED = 30;
export const DISTANCE_TARGET_CM = 15;

export interface NearbyPeer {
  id: string;
  handle: string;
  avatarStyle: string;
  message: string;
  isClose: boolean;
  joinedAt: number;
  lastSeen: number;
}

export interface SparkNotification {
  peerId: string;
  peerHandle: string;
  peerAvatar: string;
  messageFromPeer: string;
  timestamp: number;
}

interface ProximityContextValue {
  enabled: boolean;
  setEnabled: (val: boolean) => void;
  toggleEnabled: () => void;
  customMessage: string;
  setCustomMessage: (msg: string) => void;
  resetMessage: () => void;
  peers: NearbyPeer[];
  selectedPeerId: string | null;
  selectPeer: (id: string | null) => void;
  isHoldingClose: boolean;
  setHoldingClose: (holding: boolean) => void;
  holdSeconds: number;
  isConnectedSpark: boolean;
  notification: SparkNotification | null;
  dismissNotification: () => void;
  triggerDemoSpark: () => void;
  isModalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
}

const ProximityContext = createContext<ProximityContextValue | undefined>(undefined);

export const ProximityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, campus } = useAuth();
  const [enabled, setEnabledState] = useState<boolean>(() =>
    safeStorage.getItem<boolean>(PROX_ENABLED_KEY, false)
  );
  const [customMessage, setCustomMessageState] = useState<string>(() =>
    safeStorage.getItem<string>(PROX_MESSAGE_KEY, DEFAULT_MESSAGE)
  );
  const [peers, setPeers] = useState<NearbyPeer[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [isHoldingClose, setHoldingClose] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [isConnectedSpark, setIsConnectedSpark] = useState(false);
  const [notification, setNotification] = useState<SparkNotification | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const bcRef = useRef<BroadcastChannel | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const sentSparkRef = useRef<boolean>(false);

  const setEnabled = useCallback((val: boolean) => {
    setEnabledState(val);
    safeStorage.setItem(PROX_ENABLED_KEY, val);
    if (!val) {
      setHoldingClose(false);
      setHoldSeconds(0);
      setPeers([]);
      setSelectedPeerId(null);
      setIsConnectedSpark(false);
      sentSparkRef.current = false;
    }
  }, []);

  const toggleEnabled = useCallback(() => {
    playHapticSound('click');
    setEnabled(!enabled);
  }, [enabled, setEnabled]);

  const setCustomMessage = useCallback((msg: string) => {
    const trimmed = msg.slice(0, 200);
    setCustomMessageState(trimmed);
    safeStorage.setItem(PROX_MESSAGE_KEY, trimmed);
  }, []);

  const resetMessage = useCallback(() => {
    setCustomMessageState(DEFAULT_MESSAGE);
    safeStorage.setItem(PROX_MESSAGE_KEY, DEFAULT_MESSAGE);
  }, []);

  const fireSpark = useCallback((peer: NearbyPeer) => {
    if (sentSparkRef.current) return;
    sentSparkRef.current = true;
    setIsConnectedSpark(true);
    playHapticSound('spark', false);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([80, 60, 120]);
    }
    setNotification({
      peerId: peer.id,
      peerHandle: peer.handle,
      peerAvatar: peer.avatarStyle,
      messageFromPeer: peer.message || DEFAULT_MESSAGE,
      timestamp: Date.now(),
    });
  }, []);

  // Ephemeral Realtime Channel (zero database writes, zero schema changes!)
  useEffect(() => {
    if (!enabled || !profile) return;

    const channelName = `quadanon:proximity:${campus.id}`;
    const myPayload = {
      id: profile.id,
      handle: profile.handle,
      avatarStyle: profile.avatarStyle,
      message: customMessage || DEFAULT_MESSAGE,
      isClose: isHoldingClose,
      joinedAt: Date.now(),
    };

    // 1. Local BroadcastChannel for instant multi-tab/local testing
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(channelName);
      bcRef.current = bc;
      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || data.id === profile.id) return;

        if (data.type === 'ping') {
          setPeers((prev) => {
            const existing = prev.find((p) => p.id === data.peer.id);
            const updated: NearbyPeer = { ...data.peer, lastSeen: Date.now() };
            if (existing) return prev.map((p) => (p.id === updated.id ? updated : p));
            return [...prev, updated];
          });
        } else if (data.type === 'leave') {
          setPeers((prev) => prev.filter((p) => p.id !== data.id));
        } else if (data.type === 'spark' && data.targetId === profile.id) {
          fireSpark(data.from);
        }
      };

      bc.postMessage({ type: 'ping', id: profile.id, peer: myPayload });
    }

    // Periodic heartbeat ping for local peers
    const pingInterval = window.setInterval(() => {
      if (bcRef.current) {
        bcRef.current.postMessage({
          type: 'ping',
          id: profile.id,
          peer: { ...myPayload, message: customMessage || DEFAULT_MESSAGE, isClose: isHoldingClose },
        });
      }
      // Prune stale peers > 8s
      setPeers((prev) => prev.filter((p) => Date.now() - p.lastSeen < 8000 || p.id.startsWith('demo_')));
    }, 2500);

    // 2. Supabase Realtime Ephemeral Presence & Broadcast (no DB tables modified!)
    let sbChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured) {
      sbChannel = supabase.channel(channelName, {
        config: { presence: { key: profile.id } },
      });
      channelRef.current = sbChannel;

      sbChannel
        .on('presence', { event: 'sync' }, () => {
          const state = sbChannel!.presenceState<{
            id: string;
            handle: string;
            avatarStyle: string;
            message: string;
            isClose: boolean;
            joinedAt: number;
          }>();
          const list: NearbyPeer[] = [];
          Object.values(state).forEach((entries) => {
            entries.forEach((entry) => {
              if (entry.id !== profile.id) {
                list.push({
                  id: entry.id,
                  handle: entry.handle,
                  avatarStyle: entry.avatarStyle,
                  message: entry.message || DEFAULT_MESSAGE,
                  isClose: !!entry.isClose,
                  joinedAt: entry.joinedAt || Date.now(),
                  lastSeen: Date.now(),
                });
              }
            });
          });
          setPeers(list);
        })
        .on('broadcast', { event: 'spark' }, (payload) => {
          const data = payload.payload as { targetId?: string; from?: NearbyPeer };
          if (data?.targetId === profile.id && data.from) {
            fireSpark(data.from);
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await sbChannel?.track(myPayload);
          }
        });
    }

    return () => {
      window.clearInterval(pingInterval);
      if (bc) {
        bc.postMessage({ type: 'leave', id: profile.id });
        bc.close();
        bcRef.current = null;
      }
      if (sbChannel) {
        supabase.removeChannel(sbChannel);
        channelRef.current = null;
      }
    };
  }, [enabled, profile, campus.id, customMessage, isHoldingClose, fireSpark]);

  // Keep Supabase presence updated when message or close-range hold changes
  useEffect(() => {
    if (!enabled || !profile || !channelRef.current) return;
    channelRef.current
      .track({
        id: profile.id,
        handle: profile.handle,
        avatarStyle: profile.avatarStyle,
        message: customMessage || DEFAULT_MESSAGE,
        isClose: isHoldingClose,
        joinedAt: Date.now(),
      })
      .catch(() => {});
  }, [enabled, profile, customMessage, isHoldingClose]);

  // Auto-select first nearby peer when available
  useEffect(() => {
    if (peers.length > 0 && !selectedPeerId) {
      setSelectedPeerId(peers[0].id);
    } else if (peers.length === 0) {
      setSelectedPeerId(null);
    }
  }, [peers, selectedPeerId]);

  const activePeer = peers.find((p) => p.id === selectedPeerId) || peers[0] || null;

  // 30-second continuous close-range timer
  useEffect(() => {
    if (!enabled || !isHoldingClose || isConnectedSpark) {
      if (!isHoldingClose) {
        setHoldSeconds(0);
      }
      return;
    }

    const timer = window.setInterval(() => {
      setHoldSeconds((prev) => {
        const next = prev + 1;
        if (next >= HOLD_SECONDS_REQUIRED) {
          const targetPeer: NearbyPeer = activePeer || {
            id: 'nearby_friend',
            handle: 'NearbyStudent',
            avatarStyle: 'cyber_neko',
            message: customMessage || DEFAULT_MESSAGE,
            isClose: true,
            joinedAt: Date.now(),
            lastSeen: Date.now(),
          };
          // Notify peer over BroadcastChannel & Supabase Broadcast
          if (profile) {
            const fromPayload: NearbyPeer = {
              id: profile.id,
              handle: profile.handle,
              avatarStyle: profile.avatarStyle,
              message: customMessage || DEFAULT_MESSAGE,
              isClose: true,
              joinedAt: Date.now(),
              lastSeen: Date.now(),
            };
            bcRef.current?.postMessage({
              type: 'spark',
              targetId: targetPeer.id,
              from: fromPayload,
            });
            channelRef.current?.send({
              type: 'broadcast',
              event: 'spark',
              payload: { targetId: targetPeer.id, from: fromPayload },
            });
          }
          fireSpark(targetPeer);
          return HOLD_SECONDS_REQUIRED;
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [enabled, isHoldingClose, isConnectedSpark, activePeer, customMessage, profile, fireSpark]);

  const triggerDemoSpark = useCallback(() => {
    const demoPeer: NearbyPeer = {
      id: 'demo_peer',
      handle: 'CampusSpark',
      avatarStyle: 'cyber_neko',
      message: customMessage || DEFAULT_MESSAGE,
      isClose: true,
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    };
    sentSparkRef.current = false;
    fireSpark(demoPeer);
  }, [customMessage, fireSpark]);

  const dismissNotification = useCallback(() => {
    setNotification(null);
    setHoldSeconds(0);
    setHoldingClose(false);
    setIsConnectedSpark(false);
    sentSparkRef.current = false;
  }, []);

  return (
    <ProximityContext.Provider
      value={{
        enabled,
        setEnabled,
        toggleEnabled,
        customMessage,
        setCustomMessage,
        resetMessage,
        peers,
        selectedPeerId,
        selectPeer: setSelectedPeerId,
        isHoldingClose,
        setHoldingClose,
        holdSeconds,
        isConnectedSpark,
        notification,
        dismissNotification,
        triggerDemoSpark,
        isModalOpen,
        openModal: () => setIsModalOpen(true),
        closeModal: () => setIsModalOpen(false),
      }}
    >
      {children}
    </ProximityContext.Provider>
  );
};

export function useProximity() {
  const ctx = useContext(ProximityContext);
  if (!ctx) throw new Error('useProximity must be used inside ProximityProvider');
  return ctx;
}
