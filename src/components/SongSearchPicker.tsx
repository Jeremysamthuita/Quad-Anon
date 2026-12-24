import React, { useEffect, useRef, useState } from 'react';
import { Music2, Search, Play, Pause, X, Link2, Check, Loader2, Scissors } from 'lucide-react';
import { playHapticSound } from '../utils/sound';
import { MAX_STORY_DURATION_SEC } from '../utils/storyMusic';

export interface SelectedSong {
  title: string;
  artist?: string;
  url: string;
  artworkUrl?: string;
  startSec?: number;
  durationSec?: number;
}

interface ITunesTrack {
  trackId: number;
  trackName: string;
  artistName: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

interface SongSearchPickerProps {
  selectedSong: SelectedSong | null;
  onSelect: (song: SelectedSong | null) => void;
}

export const SongSearchPicker: React.FC<SongSearchPickerProps> = ({ selectedSong, onSelect }) => {
  const [mode, setMode] = useState<'search' | 'url'>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ITunesTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<number | string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  // Manual URL fallback
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');

  const stopPreview = () => {
    if (stopTimerRef.current) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPreviewingId(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  // Debounced live search against public keyless iTunes Search API
  useEffect(() => {
    if (mode !== 'search') return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=song&limit=8`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error('Music search failed');
        const data = (await res.json()) as { results?: ITunesTrack[] };
        const playable = (data.results || []).filter((t) => Boolean(t.previewUrl));
        setResults(playable);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setSearchError('Could not load songs right now. Try again or paste a link.');
        }
      } finally {
        setIsSearching(false);
      }
    }, 380);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, mode]);

  const playUrlPreview = (id: number | string, url: string, startSec = 0, durationSec = 30) => {
    setPreviewError(null);
    if (previewingId === id) {
      stopPreview();
      return;
    }
    stopPreview();

    try {
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.muted = false;
      audio.volume = 0.85;
      audio.onended = () => setPreviewingId(null);
      audio.onerror = () => {
        setPreviewError('Could not stream this audio preview.');
        setPreviewingId(null);
      };

      // Seek safely only after metadata is ready (prevents InvalidStateError in strict browsers)
      if (startSec > 0) {
        audio.addEventListener(
          'loadedmetadata',
          () => {
            try {
              audio.currentTime = Math.min(startSec, Math.max(0, audio.duration - 1));
            } catch {
              // ignore seek error
            }
          },
          { once: true }
        );
      }

      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          setPreviewingId(id);
          stopTimerRef.current = window.setTimeout(() => {
            stopPreview();
          }, durationSec * 1000);
        }).catch(() => {
          setPreviewError('Audio blocked by browser — try tapping Play or check volume.');
          setPreviewingId(null);
        });
      }
    } catch {
      setPreviewError('Could not play this audio preview.');
      setPreviewingId(null);
    }
  };

  const handleChooseTrack = (track: ITunesTrack) => {
    if (!track.previewUrl) return;
    stopPreview();
    playHapticSound('pop');
    onSelect({
      title: track.trackName,
      artist: track.artistName,
      url: track.previewUrl,
      artworkUrl: track.artworkUrl100,
      startSec: 0,
      durationSec: 15,
    });
    setQuery('');
    setResults([]);
  };

  const handleApplyManualUrl = () => {
    if (!manualUrl.trim()) return;
    stopPreview();
    playHapticSound('pop');
    onSelect({
      title: manualTitle.trim() || 'Attached Song',
      url: manualUrl.trim(),
      startSec: 0,
      durationSec: 15,
    });
    setManualUrl('');
    setManualTitle('');
  };

  const startSec = selectedSong?.startSec ?? 0;
  const durationSec = selectedSong?.durationSec ?? 15;
  const isDirectAudio = selectedSong
    ? /\.(mp3|wav|m4a|ogg|aac|flac)(\?.*)?$/i.test(selectedSong.url)
    : false;

  return (
    <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
      {/* Persistent hidden audio element so browsers reliably allow click-triggered preview */}
      <audio
        ref={audioRef}
        preload="auto"
        playsInline
        onEnded={() => setPreviewingId(null)}
        onError={() => {
          setPreviewError('Preview unavailable for this track.');
          setPreviewingId(null);
        }}
      />

      {selectedSong ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-coral)] bg-[var(--accent-coral)]/10 p-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {selectedSong.artworkUrl ? (
                <img
                  src={selectedSong.artworkUrl}
                  alt={selectedSong.title}
                  className="h-10 w-10 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-coral)] text-white">
                  <Music2 size={18} />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-extrabold text-[var(--text)]">
                  {selectedSong.title}
                </p>
                <p className="truncate text-[10px] text-[var(--muted)]">
                  {selectedSong.artist || 'Attached track'} · {startSec}s–
                  {Math.min(MAX_STORY_DURATION_SEC, startSec + durationSec)}s ({durationSec}s)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopPreview();
                onSelect(null);
              }}
              aria-label="Remove song"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--accent-crimson)]"
            >
              <X size={14} />
            </button>
          </div>

          {/* Crop / Trim Selected Song Clip (max 30s) */}
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text)]">
                <Scissors size={12} className="text-[var(--accent-coral)]" />
                Crop Song Clip (max 30s)
              </span>
              {isDirectAudio && (
                <button
                  type="button"
                  onClick={() =>
                    playUrlPreview('selected-clip', selectedSong.url, startSec, durationSec)
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-coral)] px-2.5 py-1 font-mono text-[10px] font-extrabold text-white"
                >
                  {previewingId === 'selected-clip' ? (
                    <>
                      <Pause size={11} /> Stop
                    </>
                  ) : (
                    <>
                      <Play size={11} /> Preview Clip
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] text-[var(--muted)]">
                  <span>Start at</span>
                  <span className="font-bold text-[var(--text)]">{startSec}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={startSec}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    const maxDur = Math.max(5, MAX_STORY_DURATION_SEC - nextStart);
                    onSelect({
                      ...selectedSong,
                      startSec: nextStart,
                      durationSec: Math.min(durationSec, maxDur),
                    });
                  }}
                  className="w-full accent-[var(--accent-coral)]"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] text-[var(--muted)]">
                  <span>Clip length</span>
                  <span className="font-bold text-[var(--text)]">{durationSec}s</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={Math.max(5, MAX_STORY_DURATION_SEC - startSec)}
                  step={1}
                  value={durationSec}
                  onChange={(e) => {
                    onSelect({
                      ...selectedSong,
                      durationSec: Number(e.target.value),
                    });
                  }}
                  className="w-full accent-[var(--accent-coral)]"
                />
              </label>
            </div>
          </div>

          {previewError && (
            <p className="font-mono text-[10px] text-[var(--accent-crimson)]">{previewError}</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[var(--text)]">
              <Music2 size={14} className="text-[var(--accent-coral)]" />
              <span>Add Music</span>
            </div>
            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
              <button
                type="button"
                onClick={() => setMode('search')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap ${
                  mode === 'search' ? 'bg-[var(--accent-coral)] text-white' : 'text-[var(--muted)]'
                }`}
              >
                <Search size={10} /> Search
              </button>
              <button
                type="button"
                onClick={() => setMode('url')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap ${
                  mode === 'url' ? 'bg-[var(--accent-coral)] text-white' : 'text-[var(--muted)]'
                }`}
              >
                <Link2 size={10} /> Link
              </button>
            </div>
          </div>

          {mode === 'search' ? (
            <div className="space-y-2">
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search song title or artist..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2 pl-9 pr-8 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-coral)]"
                />
                {isSearching && (
                  <Loader2
                    size={14}
                    className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-[var(--muted)]"
                  />
                )}
              </div>

              {(searchError || previewError) && (
                <p className="font-mono text-[10px] text-[var(--accent-crimson)]">
                  {searchError || previewError}
                </p>
              )}

              {results.length > 0 && (
                <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
                  {results.map((track) => {
                    const isPrev = previewingId === track.trackId;
                    return (
                      <div
                        key={track.trackId}
                        onClick={() => handleChooseTrack(track)}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 transition-colors hover:border-[var(--accent-coral)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {track.artworkUrl100 ? (
                            <img
                              src={track.artworkUrl100}
                              alt={track.trackName}
                              className="h-9 w-9 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-coral)]/20 text-[var(--accent-coral)]">
                              <Music2 size={14} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-mono text-xs font-bold text-[var(--text)]">
                              {track.trackName}
                            </p>
                            <p className="truncate text-[10px] text-[var(--muted)]">
                              {track.artistName}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (track.previewUrl) {
                                playUrlPreview(track.trackId, track.previewUrl, 0, 30);
                              }
                            }}
                            aria-label={isPrev ? 'Pause preview' : 'Preview song'}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--accent-coral)]"
                          >
                            {isPrev ? <Pause size={12} /> : <Play size={12} />}
                          </button>
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-coral)] text-white">
                            <Check size={12} />
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="url"
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="Paste .mp3/.wav URL, YouTube, or Spotify link"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none focus:border-[var(--accent-coral)]"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="Song title (optional)"
                  className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyManualUrl}
                  disabled={!manualUrl.trim()}
                  className="rounded-xl bg-[var(--accent-coral)] px-3 py-2 font-mono text-xs font-extrabold text-white disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
