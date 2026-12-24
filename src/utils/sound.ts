import { useEffect, useState } from 'react';
import { safeStorage } from '../lib/storage';

const SOUND_STORAGE_KEY = 'quadanon.soundEnabled';
const SOUND_EVENT = 'quadanon:sound-change';

// Subtle Web Audio API quiet tactile, whisper & DM sound synthesizer
let audioCtx: AudioContext | null = null;
let lastPlayedAt = 0;
let lastReactionPlayedAt = 0;

export function isSoundEnabled(): boolean {
  return safeStorage.getItem<boolean>(SOUND_STORAGE_KEY, true);
}

export function setSoundEnabled(enabled: boolean): void {
  safeStorage.setItem(SOUND_STORAGE_KEY, enabled);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: enabled }));
  }
}

export function toggleSoundEnabled(): boolean {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  if (next) {
    playHapticSound('click', true);
  }
  return next;
}

export function useSoundSettings() {
  const [enabled, setEnabledState] = useState<boolean>(() => isSoundEnabled());

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<boolean>;
      if (typeof custom.detail === 'boolean') {
        setEnabledState(custom.detail);
      } else {
        setEnabledState(isSoundEnabled());
      }
    };
    window.addEventListener(SOUND_EVENT, handler);
    return () => window.removeEventListener(SOUND_EVENT, handler);
  }, []);

  const toggle = () => {
    const next = toggleSoundEnabled();
    setEnabledState(next);
    return next;
  };

  const setEnabled = (value: boolean) => {
    setSoundEnabled(value);
    setEnabledState(value);
  };

  return { soundEnabled: enabled, toggleSound: toggle, setSoundEnabled: setEnabled };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxClass) {
      audioCtx = new AudioCtxClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

let audioUnlockInstalled = false;

export function installAudioUnlock(): void {
  if (typeof window === 'undefined' || audioUnlockInstalled) return;
  audioUnlockInstalled = true;
  const unlock = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // ignore autoplay restriction errors
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
}

export type SoundType =
  | 'click'
  | 'pop'
  | 'snap'
  | 'send'
  | 'vote'
  | 'badge'
  | 'whisper'
  | 'dm'
  | 'spark'
  | 'throw'
  | 'notify';

export function playHapticSound(type: SoundType, force = false) {
  if (!force && !isSoundEnabled()) return;

  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < 180) return;
  if (type === 'vote' && nowMs - lastReactionPlayedAt < 350) return;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    lastPlayedAt = nowMs;
    if (type === 'vote') lastReactionPlayedAt = nowMs;

    const now = ctx.currentTime;

    // Quiet, airy whisper breath when sending a Whisper
    if (type === 'whisper' || type === 'throw') {
      const duration = type === 'throw' ? 0.28 : 0.34;
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(type === 'throw' ? 1800 : 2800, now);
      if (type === 'throw') {
        bandpass.frequency.exponentialRampToValueAtTime(4200, now + duration);
      }
      bandpass.Q.setValueAtTime(2.0, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(0.042, now + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      noise.connect(bandpass);
      bandpass.connect(gain);
      gain.connect(ctx.destination);

      noise.start(now);
      noise.stop(now + duration);
      return;
    }

    // Soft quiet double-note chime for mutual proximity spark
    if (type === 'spark') {
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const start = now + idx * 0.085;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0005, start);
        gain.gain.linearRampToValueAtTime(0.038, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.3);
      });
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'dm') {
      // Clear, warm droplet blip for Shadow DMs
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.095, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      osc.start(now);
      osc.stop(now + 0.21);
    } else if (type === 'notify') {
      // Crisp two-tone web notification alert chime (audible even in browser tabs)
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(987.77, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (type === 'click') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(460, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.035);
      gain.gain.setValueAtTime(0.028, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.04);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (type === 'pop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.07);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.085);
    } else if (type === 'vote') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.045);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (type === 'snap') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.055);
      gain.gain.setValueAtTime(0.026, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.065);
    } else if (type === 'send') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(500, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === 'badge') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(783.99, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.22);
    }
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('Unable to play the QuadAnon interface sound.', error);
    }
  }
}
