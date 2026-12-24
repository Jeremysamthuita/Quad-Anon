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
    label: 'Echo Slow',
    description: 'Slightly slowed & masked',
    playbackRate: 0.85,
    preservesPitch: false,
  },
];

export function applyVoiceEffect(audio: HTMLAudioElement, effectId: VoiceEffectId): void {
  const preset = VOICE_EFFECTS.find((e) => e.id === effectId) || VOICE_EFFECTS[0];
  audio.playbackRate = preset.playbackRate;
  // Disable pitch preservation so playbackRate shifts pitch for anonymity
  const anyAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ('preservesPitch' in anyAudio) anyAudio.preservesPitch = preset.preservesPitch;
  if ('mozPreservesPitch' in anyAudio) anyAudio.mozPreservesPitch = preset.preservesPitch;
  if ('webkitPreservesPitch' in anyAudio) anyAudio.webkitPreservesPitch = preset.preservesPitch;
}
