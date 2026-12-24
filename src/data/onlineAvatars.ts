export interface OnlineAvatarCategory {
  id: string;
  name: string;
  style: string;
}

export const ONLINE_AVATAR_COLLECTIONS: OnlineAvatarCategory[] = [
  { id: 'bottts-neutral', name: 'Robo & Mecha', style: 'bottts-neutral' },
  { id: 'adventurer', name: 'Adventurers', style: 'adventurer' },
  { id: 'lorelei', name: 'Anime & Portraits', style: 'lorelei' },
  { id: 'fun-emoji', name: 'Emoji Faces', style: 'fun-emoji' },
  { id: 'pixel-art', name: '8-Bit Pixel', style: 'pixel-art' },
  { id: 'thumbs', name: 'Thumbies', style: 'thumbs' },
  { id: 'micah', name: 'Sketches', style: 'micah' },
  { id: 'notionists-neutral', name: 'Monochrome', style: 'notionists-neutral' },
];

export function getDiceBearAvatarUrl(collection: string, seed: string): string {
  const cleanSeed = encodeURIComponent(seed.trim() || 'quadanon');
  return `https://api.dicebear.com/9.x/${collection}/svg?seed=${cleanSeed}`;
}

export function generateRandomSeed(): string {
  const words = [
    'cyber',
    'neon',
    'shadow',
    'phantom',
    'spark',
    'vortex',
    'glide',
    'echo',
    'stellar',
    'astro',
    'solar',
    'aurora',
    'pulse',
    'glitch',
    'nova',
    'mystic',
    'quartz',
    'pixel',
    'drift',
    'lunar',
  ];
  const w1 = words[Math.floor(Math.random() * words.length)];
  const w2 = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(Math.random() * 900 + 100);
  return `${w1}_${w2}_${num}`;
}
