import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, SkipForward, Volume2, VolumeX } from 'lucide-react';
import {
  fetchAndParseVast,
  fireVastTrackingUrls,
  type ParsedVastAd,
  type VastTrackingEvent,
} from '../utils/vast';

interface VastPreRollPlayerProps {
  vastUrl: string;
  onComplete: () => void;
}

/**
 * Responsive VAST pre-roll video ad overlay displayed before the main door video.
 * Gracefully calls `onComplete()` immediately on timeout, empty VAST, CORS block,
 * or playback error so the main video always plays unobstructed.
 */
export function VastPreRollPlayer({ vastUrl, onComplete }: VastPreRollPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const completedRef = useRef(false);
  const impressionFiredRef = useRef(false);
  const firedEventsRef = useRef<Set<VastTrackingEvent>>(new Set());

  const [ad, setAd] = useState<ParsedVastAd | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  const finishPreRoll = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  // Fetch & parse VAST XML; fail open immediately to the main video on any error
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void fetchAndParseVast(vastUrl, controller.signal).then((parsed) => {
      if (!active) return;
      if (!parsed) {
        finishPreRoll();
        return;
      }
      setAd(parsed);
      setRemainingSec(parsed.durationSec);
      setLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [vastUrl, finishPreRoll]);

  // Start playback when VAST ad media is ready (falls back to muted autoplay if browser requires it)
  useEffect(() => {
    if (!ad) return;
    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1;
    video.play().catch(() => {
      // Retry muted so ad plays cleanly on strict mobile/desktop autoplay policies
      video.muted = true;
      setIsMuted(true);
      video.play().catch(() => {
        finishPreRoll();
      });
    });
  }, [ad, finishPreRoll]);

  const fireOnce = useCallback(
    (event: VastTrackingEvent) => {
      if (!ad || firedEventsRef.current.has(event)) return;
      firedEventsRef.current.add(event);
      fireVastTrackingUrls(ad.trackingEvents[event]);
    },
    [ad],
  );

  const handlePlaying = () => {
    if (ad && !impressionFiredRef.current) {
      impressionFiredRef.current = true;
      fireVastTrackingUrls(ad.impressionUrls);
    }
    fireOnce('start');
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const current = video.currentTime || 0;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : ad?.durationSec ?? 0;

    setElapsedSec(current);
    if (duration > 0) {
      setRemainingSec(Math.max(0, Math.ceil(duration - current)));
      const ratio = current / duration;
      if (ratio >= 0.25) fireOnce('firstQuartile');
      if (ratio >= 0.5) fireOnce('midpoint');
      if (ratio >= 0.75) fireOnce('thirdQuartile');
    }
  };

  const handleEnded = () => {
    fireOnce('complete');
    finishPreRoll();
  };

  const handleSkip = () => {
    fireOnce('skip');
    finishPreRoll();
  };

  const handleToggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  if (loading || !ad) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-full w-full flex-col items-center justify-center bg-black px-6 text-center"
      >
        <Loader2 className="mb-3 h-9 w-9 animate-spin text-[#e01b24]" aria-hidden="true" />
        <p className="font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.16em] text-[#dfd5d1]">
          Preparing video…
        </p>
      </div>
    );
  }

  const canSkip = elapsedSec >= ad.skipOffsetSec;
  const skipWait = Math.max(0, Math.ceil(ad.skipOffsetSec - elapsedSec));

  return (
    <div
      data-vast-preroll="active"
      className="relative flex h-full w-full items-center justify-center bg-black"
    >
      <video
        ref={videoRef}
        src={ad.mediaUrl}
        playsInline
        autoPlay
        preload="auto"
        onPlaying={handlePlaying}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onError={finishPreRoll}
        className="h-full w-full max-h-full max-w-full bg-black object-contain"
      >
        <source src={ad.mediaUrl} type={ad.mediaType} />
      </video>

      {/* Top-Left Ad Badge & Countdown */}
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 sm:left-5 sm:top-5">
        <span className="border border-[#6e2128] bg-black/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f5ece8]">
          Advertisement{remainingSec !== null ? ` · ${remainingSec}s` : ''}
        </span>
      </div>

      {/* Top-Right Mute Toggle */}
      <div className="absolute right-3 top-3 z-20 sm:right-5 sm:top-5">
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={isMuted ? 'Unmute advertisement' : 'Mute advertisement'}
          className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#5f1e24] bg-black/80 px-3 py-1.5 text-xs font-semibold text-[#f2e8e4] hover:border-[#e01b24] cursor-pointer"
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
        </button>
      </div>

      {/* Bottom Controls: Optional Sponsor Link (new tab on click only) + Skip Ad */}
      <div className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 sm:inset-x-5 sm:bottom-5">
        <div>
          {ad.clickThroughUrl && (
            <a
              href={ad.clickThroughUrl}
              target="_blank"
              rel="noopener noreferrer sponsored"
              referrerPolicy="no-referrer-when-downgrade"
              onClick={() => fireVastTrackingUrls(ad.clickTrackingUrls)}
              className="inline-flex min-h-[40px] items-center gap-2 border border-[#731820] bg-black/85 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#f5ece8] hover:border-[#e01b24] hover:bg-[#1e070a]"
            >
              <span>Learn More</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#e04850]" aria-hidden="true" />
            </a>
          )}
        </div>

        <button
          type="button"
          disabled={!canSkip}
          onClick={handleSkip}
          className="inline-flex min-h-[40px] items-center gap-2 border border-[#c9202a] bg-black/85 px-4 py-2 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#8f0c14] cursor-pointer disabled:cursor-default disabled:border-[#4c1c20] disabled:text-[#b9ada7]"
        >
          <span>{canSkip ? 'Skip Ad' : `Skip in ${skipWait}s`}</span>
          {canSkip && <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
