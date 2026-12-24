import React, { useEffect, useRef, useState } from 'react';
import { Music2, Play, Pause, ExternalLink, Volume2, VolumeX } from 'lucide-react';
import { StorySongAttachment, MAX_STORY_DURATION_SEC } from '../utils/storyMusic';

interface StorySongPlayerProps {
  song: StorySongAttachment;
  compact?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  paused?: boolean;
  onToggleMute?: () => void;
  darkOverlay?: boolean;
}

export const StorySongPlayer: React.FC<StorySongPlayerProps> = ({
  song,
  compact = false,
  autoPlay = false,
  muted = false,
  paused = false,
  onToggleMute,
  darkOverlay = false,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [showEmbed, setShowEmbed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipTimerRef = useRef<number | null>(null);

  const startSec = song.startSec ?? 0;
  const clipDuration = Math.max(5, Math.min(MAX_STORY_DURATION_SEC, song.durationSec ?? 15));

  const clearClipTimer = () => {
    if (clipTimerRef.current) {
      window.clearTimeout(clipTimerRef.current);
      clipTimerRef.current = null;
    }
  };

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
  }, [muted]);

  // Pause / resume when parent story viewer is paused or held
  useEffect(() => {
    const el = audioRef.current;
    if (!el || song.kind !== 'audio') return;
    if (paused) {
      clearClipTimer();
      el.pause();
      setIsPlaying(false);
    } else if (autoPlay) {
      el.muted = muted;
      el.play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    }
  }, [paused, autoPlay, muted, song.kind]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || song.kind !== 'audio' || !autoPlay) return;

    const begin = () => {
      try {
        if (startSec > 0 && el.duration) {
          el.currentTime = Math.min(startSec, Math.max(0, el.duration - 1));
        }
      } catch {
        // ignore seek error
      }
      el.muted = muted;
      if (paused) {
        setIsPlaying(false);
        return;
      }
      el.play()
        .then(() => {
          setIsPlaying(true);
          clearClipTimer();
          clipTimerRef.current = window.setTimeout(() => {
            el.pause();
            setIsPlaying(false);
          }, clipDuration * 1000);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    };

    if (el.readyState >= 1) {
      begin();
    } else {
      el.onloadedmetadata = begin;
    }

    return () => {
      clearClipTimer();
      el.pause();
      el.muted = true;
      try {
        el.currentTime = 0;
      } catch {
        // ignore reset error
      }
    };
  }, [song.url, song.kind, autoPlay, startSec, clipDuration]);

  const toggleAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      clearClipTimer();
      el.pause();
      setIsPlaying(false);
    } else {
      if (startSec > 0 && el.duration) {
        try {
          el.currentTime = Math.min(startSec, Math.max(0, el.duration - 1));
        } catch {
          // ignore
        }
      }
      el.play()
        .then(() => {
          setIsPlaying(true);
          clearClipTimer();
          clipTimerRef.current = window.setTimeout(() => {
            el.pause();
            setIsPlaying(false);
          }, clipDuration * 1000);
        })
        .catch(() => setIsPlaying(false));
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`rounded-2xl border ${
        darkOverlay
          ? 'border-white/15 bg-white/10 text-white backdrop-blur-md'
          : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]'
      } ${compact ? 'p-2' : 'p-2.5'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {song.artworkUrl ? (
            <img
              src={song.artworkUrl}
              alt={song.title}
              className="h-9 w-9 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-coral)] text-white">
              <Music2 size={15} className={isPlaying ? 'animate-spin' : ''} />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-bold">{song.title}</p>
            <p
              className={`truncate text-[10px] ${darkOverlay ? 'text-white/70' : 'text-[var(--muted)]'}`}
            >
              {song.artist || 'Attached song'} · {clipDuration}s clip
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {song.kind === 'audio' && (
            <>
              <audio
                ref={audioRef}
                src={song.url}
                preload="auto"
                playsInline
                onEnded={() => {
                  clearClipTimer();
                  setIsPlaying(false);
                }}
              />
              {onToggleMute && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMute();
                  }}
                  aria-label={muted ? 'Unmute song' : 'Mute song'}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                    darkOverlay
                      ? 'border-white/20 bg-white/10 text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                  }`}
                >
                  {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
              )}
              <button
                type="button"
                onClick={toggleAudio}
                aria-label={isPlaying ? 'Pause song' : 'Play song'}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent-coral)] px-2.5 font-mono text-[10px] font-extrabold text-white whitespace-nowrap"
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
            </>
          )}

          {(song.kind === 'youtube' || song.kind === 'spotify') && (
            <button
              type="button"
              onClick={() => setShowEmbed((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent-coral)] px-2.5 font-mono text-[10px] font-extrabold text-white whitespace-nowrap"
            >
              <Play size={12} />
              <span>{showEmbed ? 'Hide' : 'Play'}</span>
            </button>
          )}

          <a
            href={song.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open song in browser"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
              darkOverlay
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {showEmbed && song.embedUrl && (
        <div className="mt-2 overflow-hidden rounded-xl border border-[var(--border)] bg-black">
          <iframe
            src={song.embedUrl}
            title={song.title}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className={`w-full border-0 ${song.kind === 'spotify' ? 'h-20' : 'aspect-video'}`}
          />
        </div>
      )}
    </div>
  );
};
