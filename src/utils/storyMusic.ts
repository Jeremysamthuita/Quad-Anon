export interface StorySongAttachment {
  title: string;
  artist?: string;
  url: string;
  artworkUrl?: string;
  startSec?: number;
  durationSec?: number;
  kind: 'audio' | 'youtube' | 'spotify' | 'link';
  embedUrl?: string;
}

const SONG_MARKER = '[[SONG:';
const SONG_END = ']]';
const MAX_DB_CAPTION_LEN = 500;
export const MAX_STORY_DURATION_SEC = 30;

export function detectSongKind(rawUrl: string): {
  kind: StorySongAttachment['kind'];
  embedUrl?: string;
} {
  const url = rawUrl.trim();
  const lower = url.toLowerCase();

  if (/\.(mp3|wav|m4a|ogg|aac|flac)(\?.*)?$/i.test(lower)) {
    return { kind: 'audio' };
  }

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch?.[1]) {
    return {
      kind: 'youtube',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
    };
  }

  const spMatch = url.match(/open\.spotify\.com\/(track|album|playlist)\/([a-zA-Z0-9]+)/);
  if (spMatch?.[1] && spMatch?.[2]) {
    return {
      kind: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}`,
    };
  }

  return { kind: 'link' };
}

/**
 * Encodes song metadata + clip crop (startSec, durationSec <= 30) inside caption
 * while strictly honoring Postgres CHECK (char_length(caption) <= 500).
 */
export function encodeSongInCaption(
  caption: string,
  song?: {
    title: string;
    artist?: string;
    url: string;
    artworkUrl?: string;
    startSec?: number;
    durationSec?: number;
  } | null
): string {
  const cleanCaption = caption.trim();
  if (!song || !song.url.trim()) {
    return cleanCaption.slice(0, MAX_DB_CAPTION_LEN);
  }

  const start = Math.max(0, Math.min(25, Math.round(song.startSec ?? 0)));
  const dur = Math.max(5, Math.min(MAX_STORY_DURATION_SEC, Math.round(song.durationSec ?? 15)));

  const compactPayload = JSON.stringify({
    t: (song.title.trim() || 'Song').slice(0, 55),
    a: song.artist?.trim() ? song.artist.trim().slice(0, 35) : undefined,
    u: song.url.trim(),
    s: start > 0 ? start : undefined,
    d: dur !== 15 ? dur : undefined,
    img: song.artworkUrl?.trim() || undefined,
  });

  let finalTag = `${SONG_MARKER}${compactPayload}${SONG_END}`;
  if (cleanCaption.length + 1 + finalTag.length > MAX_DB_CAPTION_LEN) {
    const noImgPayload = JSON.stringify({
      t: (song.title.trim() || 'Song').slice(0, 45),
      a: song.artist?.trim() ? song.artist.trim().slice(0, 25) : undefined,
      u: song.url.trim(),
      s: start > 0 ? start : undefined,
      d: dur !== 15 ? dur : undefined,
    });
    finalTag = `${SONG_MARKER}${noImgPayload}${SONG_END}`;
  }

  if (finalTag.length >= MAX_DB_CAPTION_LEN) {
    return cleanCaption.slice(0, MAX_DB_CAPTION_LEN);
  }

  const availableForText = Math.max(0, MAX_DB_CAPTION_LEN - finalTag.length - 1);
  const trimmedText = cleanCaption.slice(0, availableForText);
  return trimmedText ? `${trimmedText}\n${finalTag}` : finalTag;
}

export function parseSongFromCaption(rawCaption: string): {
  cleanCaption: string;
  song: StorySongAttachment | null;
} {
  if (!rawCaption) return { cleanCaption: '', song: null };
  const idx = rawCaption.indexOf(SONG_MARKER);
  if (idx === -1) {
    return { cleanCaption: rawCaption, song: null };
  }
  const endIdx = rawCaption.indexOf(SONG_END, idx + SONG_MARKER.length);
  if (endIdx === -1) {
    // Strip truncated marker if an older row ever exceeded 500 chars
    return { cleanCaption: rawCaption.slice(0, idx).trim(), song: null };
  }

  const jsonStr = rawCaption.slice(idx + SONG_MARKER.length, endIdx);
  const cleanCaption = (
    rawCaption.slice(0, idx) + rawCaption.slice(endIdx + SONG_END.length)
  ).trim();

  try {
    const parsed = JSON.parse(jsonStr) as {
      title?: string;
      artist?: string;
      url?: string;
      artworkUrl?: string;
      t?: string;
      a?: string;
      u?: string;
      s?: number;
      d?: number;
      img?: string;
    };
    const url = parsed.u || parsed.url;
    if (!url) return { cleanCaption, song: null };
    const { kind, embedUrl } = detectSongKind(url);
    return {
      cleanCaption,
      song: {
        title: parsed.t || parsed.title || 'Attached Song',
        artist: parsed.a || parsed.artist,
        url,
        artworkUrl: parsed.img || parsed.artworkUrl,
        startSec: Math.max(0, Math.min(25, Number(parsed.s ?? 0))),
        durationSec: Math.max(5, Math.min(MAX_STORY_DURATION_SEC, Number(parsed.d ?? 15))),
        kind,
        embedUrl,
      },
    };
  } catch {
    return { cleanCaption, song: null };
  }
}
