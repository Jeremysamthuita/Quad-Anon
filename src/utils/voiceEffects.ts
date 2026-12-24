export type VoiceEffectId = 'clean' | 'deep' | 'chipmunk' | 'robotic';

export interface VoiceEffectPreset {
  id: VoiceEffectId;
  label: string;
  description: string;
  playbackRate: number;
  preservesPitch: boolean;
}

export const VOICE_EFFECTS: VoiceEffectPreset[] = [
  {
    id: 'clean',
    label: 'Clean',
    description: 'Natural voice',
    playbackRate: 1.0,
    preservesPitch: true,
  },
  {
    id: 'deep',
    label: 'Deep Anon',
    description: 'Low anonymous pitch',
    playbackRate: 0.72,
    preservesPitch: false,
  },
  {
    id: 'chipmunk',
    label: 'High',
    description: 'Fast playful pitch',
    playbackRate: 1.42,
    preservesPitch: false,
  },
  {
    id: 'robotic',
    label: 'Slow Mask',
    description: 'Slightly slowed & masked',
    playbackRate: 0.85,
    preservesPitch: false,
  },
];

/**
 * Picks the best MediaRecorder MIME type supported by the current browser
 * so recorded audio blobs always decode cleanly on Chrome, Edge, Firefox & Safari.
 */
export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

/**
 * Applies playbackRate and pitch-shifting flags to an HTMLAudioElement.
 * Call on loadedmetadata, on play, and whenever the user switches presets.
 */
export function applyVoiceEffect(audio: HTMLAudioElement, effectId: VoiceEffectId): void {
  const preset = VOICE_EFFECTS.find((e) => e.id === effectId) || VOICE_EFFECTS[0];
  const anyAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  // Disable pitch preservation BEFORE changing playbackRate so browsers shift pitch
  if ('preservesPitch' in anyAudio) anyAudio.preservesPitch = preset.preservesPitch;
  if ('mozPreservesPitch' in anyAudio) anyAudio.mozPreservesPitch = preset.preservesPitch;
  if ('webkitPreservesPitch' in anyAudio) anyAudio.webkitPreservesPitch = preset.preservesPitch;
  audio.defaultPlaybackRate = preset.playbackRate;
  audio.playbackRate = preset.playbackRate;
}
