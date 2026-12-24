import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { safeStorage } from '../../lib/storage';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { playHapticSound } from '../../utils/sound';

const PROX_ENABLED_KEY = 'quadanon.proximityEnabled';
const PROX_MESSAGE_KEY = 'quadanon.proximityMessage';
const DEFAULT_MESSAGE =
  "Hey! I'm right nearby on QuadAnon — wanna say hi and get to know each other?";

export const HOLD_SECONDS_REQUIRED = 0; // Instant detection & sound alert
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
  // Always starts OFF by default until the user toggles it on
  const [enabled, setEnabledState] = useState<boolean>(false);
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
  const alertedPeerIdsRef = useRef<Set<string>>(new Set());

  const setEnabled = useCallback((val: boolean) => {
    setEnabledState(val);
    safeStorage.setItem(PROX_ENABLED_KEY, val);
    if (!val) {
      setHoldingClose(false);
      setHoldSeconds(0);
      setPeers([]);
      setSelectedPeerId(null);
      setIsConnectedSpark(false);
      alertedPeerIdsRef.current.clear();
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

  const fireSpark = useCallback((peer: NearbyPeer, forceAlert = false) => {
    if (!forceAlert && alertedPeerIdsRef.current.has(peer.id)) return;
    alertedPeerIdsRef.current.add(peer.id);
    setIsConnectedSpark(true);
    playHapticSound('spark', true);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([100, 60, 120]);
    }
    setNotification({
      peerId: peer.id,
      peerHandle: peer.handle,
      peerAvatar: peer.avatarStyle,
      messageFromPeer: peer.message || DEFAULT_MESSAGE,
      timestamp: Date.now(),
    });
  }, []);

  // Ephemeral Realtime Channel — detects nearby QuadAnon users globally across all campuses IMMEDIATELY
  useEffect(() => {
    if (!enabled || !profile) return;

    const channelName = 'quadanon:proximity:global';
    const myPayload = {
      id: profile.id,
      handle: profile.handle,
      avatarStyle: profile.avatarStyle,
      campusCode: campus.shortCode,
      message: customMessage || DEFAULT_MESSAGE,
      isClose: true,
      joinedAt: Date.now(),
    };

    const registerAndAlertPeer = (peer: NearbyPeer) => {
      setPeers((prev) => {
        const existing = prev.find((p) => p.id === peer.id);
        const updated: NearbyPeer = { ...peer, lastSeen: Date.now() };
        if (existing) return prev.map((p) => (p.id === updated.id ? updated : p));
        return [...prev, updated];
      });
      // Immediately alert with sound when a nearby QuadAnon user is detected!
      fireSpark(peer);
    };

    // 1. Local BroadcastChannel for instant detection across tabs/local browsers
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(channelName);
      bcRef.current = bc;
      bc.onmessage = (event) => {
        const data = event.data;
        if (!data || data.id === profile.id) return;

        if (data.type === 'ping') {
          registerAndAlertPeer(data.peer);
        } else if (data.type === 'leave') {
          setPeers((prev) => prev.filter((p) => p.id !== data.id));
          alertedPeerIdsRef.current.delete(data.id);
        } else if (data.type === 'spark' && data.targetId === profile.id) {
          fireSpark(data.from, true);
        }
      };

      bc.postMessage({ type: 'ping', id: profile.id, peer: myPayload });
    }

    const pingInterval = window.setInterval(() => {
      const livePayload = { ...myPayload, message: customMessage || DEFAULT_MESSAGE };
      if (bcRef.current) {
        bcRef.current.postMessage({
          type: 'ping',
          id: profile.id,
          peer: livePayload,
        });
      }
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'announce',
          payload: livePayload,
        });
      }
      setPeers((prev) => prev.filter((p) => Date.now() - p.lastSeen < 12000));
    }, 2500);

    // 2. Supabase Realtime Presence & Broadcast for instant cross-device detection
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
                const peerObj: NearbyPeer = {
                  id: entry.id,
                  handle: entry.handle,
                  avatarStyle: entry.avatarStyle,
                  message: entry.message || DEFAULT_MESSAGE,
                  isClose: true,
                  joinedAt: entry.joinedAt || Date.now(),
                  lastSeen: Date.now(),
                };
                list.push(peerObj);
                fireSpark(peerObj);
              }
            });
          });
          setPeers((prev) => {
            const byId = new Map<string, NearbyPeer>();
            prev.forEach((p) => {
              if (Date.now() - p.lastSeen < 12000) byId.set(p.id, p);
            });
            list.forEach((p) => byId.set(p.id, p));
            return Array.from(byId.values());
          });
        })
        .on('broadcast', { event: 'announce' }, (payload) => {
          const entry = payload.payload as NearbyPeer | undefined;
          if (entry?.id && entry.id !== profile.id) {
            registerAndAlertPeer({
              id: entry.id,
              handle: entry.handle,
              avatarStyle: entry.avatarStyle,
              message: entry.message || DEFAULT_MESSAGE,
              isClose: true,
              joinedAt: entry.joinedAt || Date.now(),
              lastSeen: Date.now(),
            });
          }
        })
        .on('broadcast', { event: 'spark' }, (payload) => {
          const data = payload.payload as { targetId?: string; from?: NearbyPeer };
          if (data?.targetId === profile.id && data.from) {
            fireSpark(data.from, true);
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await sbChannel?.track(myPayload);
            await sbChannel?.send({
              type: 'broadcast',
              event: 'announce',
              payload: myPayload,
            });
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
  }, [enabled, profile, campus.shortCode, customMessage, fireSpark]);

  useEffect(() => {
    if (!enabled || !profile || !channelRef.current) return;
    channelRef.current
      .track({
        id: profile.id,
        handle: profile.handle,
        avatarStyle: profile.avatarStyle,
        message: customMessage || DEFAULT_MESSAGE,
        isClose: true,
        joinedAt: Date.now(),
      })
      .catch(() => {});
  }, [enabled, profile, customMessage]);

  useEffect(() => {
    if (peers.length > 0 && !selectedPeerId) {
      setSelectedPeerId(peers[0].id);
    } else if (peers.length === 0) {
      setSelectedPeerId(null);
    }
  }, [peers, selectedPeerId]);

  const triggerDemoSpark = useCallback(() => {
    // Real QuadAnon users only — never fabricate an imaginary CampusSpark peer.
    const realPeer = peers[0];
    if (realPeer) {
      fireSpark(realPeer, true);
    }
  }, [peers, fireSpark]);

  const dismissNotification = useCallback(() => {
    setNotification(null);
    setHoldSeconds(0);
    setHoldingClose(false);
    setIsConnectedSpark(false);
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
