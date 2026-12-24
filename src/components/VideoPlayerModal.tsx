import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Maximize2, Minimize2, Play, RotateCcw, X } from 'lucide-react';
import type { HauntedDoor } from '../data/doors';

interface VideoPlayerModalProps {
  door: HauntedDoor;
  onClose: () => void;
}

export function VideoPlayerModal({ door, onClose }: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [useFallbackEmbed, setUseFallbackEmbed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(door.videoKind === 'webm');
  const [hasError, setHasError] = useState(false);
  const [needsPlayTap, setNeedsPlayTap] = useState(false);

  const isHtml5Video = door.videoKind === 'mp4' || door.videoKind === 'webm';
  const displayTitle = door.videoTitle || door.title;

  // Lock background scroll & support ESC to close
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    // Ensure HTML5 video starts unmuted with full volume right from user click gesture
    if (videoRef.current) {
      videoRef.current.muted = false;
      videoRef.current.volume = 1;
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setNeedsPlayTap(false);
          })
          .catch(() => {
            // If browser autoplay policy blocks immediate unmuted playback, prompt user with a direct tap button
            setNeedsPlayTap(true);
            setIsLoading(false);
          });
      }
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [onClose]);

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handlePlayWithSound = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    setNeedsPlayTap(false);
    setHasError(false);
    video.play().catch(() => {
      setNeedsPlayTap(true);
    });
  };

  const handleRetryVideo = () => {
    const video = videoRef.current;
    setHasError(false);
    setNeedsPlayTap(false);
    setIsLoading(true);
    if (!video) return;
    video.muted = false;
    video.volume = 1;
    video.load();
    video.play().catch(() => {
      setNeedsPlayTap(true);
      setIsLoading(false);
    });
  };

  const handleVideoError = () => {
    if (door.videoKind === 'mp4' && door.fallbackEmbedUrl) {
      setUseFallbackEmbed(true);
      setIsLoading(false);
      return;
    }
    // For multi-source WebM video, only report fatal error when the video element has no network activity left
    const video = videoRef.current;
    if (video && video.networkState === HTMLMediaElement.NETWORK_LOADING) {
      return;
    }
    setIsLoading(false);
    setHasError(true);
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${door.numeral}: ${displayTitle}`}
      className="animate-player-in fixed inset-0 z-[2147483000] flex flex-col bg-[#020102] text-[#ece6e2]"
    >
      {/* Top Player Control Bar */}
      <div className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#3a1216]/80 bg-[#080405]/95 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-[family-name:var(--font-display)] text-sm font-bold tracking-[0.14em] text-[#c9141e] whitespace-nowrap shrink-0">
            {door.numeral}
          </span>
          <span aria-hidden="true" className="text-[#5e4d4f] hidden sm:inline">
            /
          </span>
          <span className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.06em] text-[#ede6e2] truncate">
            {displayTitle}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap border border-[#4a1e22] bg-[#12090a] px-3.5 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.12em] text-[#e6dcd8] transition-colors hover:border-[#b51822] hover:bg-[#1f0c0f] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close video player and return to the five doors"
            className="inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap border border-[#c9202a] bg-[#8f0c14] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.16em] text-white transition-colors hover:bg-[#b8141e] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>CLOSE</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Embedded Video Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {isHtml5Video && !useFallbackEmbed ? (
          <>
            <video
              ref={videoRef}
              src={door.videoSources ? undefined : door.videoUrl}
              poster={door.image}
              controls
              controlsList="nodownload"
              disablePictureInPicture
              autoPlay
              playsInline
              preload={door.videoKind === 'webm' ? 'metadata' : 'auto'}
              onLoadStart={() => {
                setHasError(false);
                if (door.videoKind === 'webm') setIsLoading(true);
              }}
              onWaiting={() => setIsLoading(true)}
              onCanPlay={() => {
                setIsLoading(false);
                setHasError(false);
              }}
              onPlaying={() => {
                setIsLoading(false);
                setNeedsPlayTap(false);
                setHasError(false);
              }}
              onError={door.videoSources ? undefined : handleVideoError}
              className="h-full w-full max-h-full max-w-full bg-black object-contain focus:outline-none"
            >
              {door.videoSources?.map((source, index) => (
                <source
                  key={source.src}
                  src={source.src}
                  type={source.type}
                  onError={
                    index === (door.videoSources?.length ?? 0) - 1
                      ? () => {
                          setIsLoading(false);
                          setHasError(true);
                        }
                      : undefined
                  }
                />
              ))}
              Your browser does not support embedded video playback.
            </video>

            {/* Streaming / Buffering Indicator */}
            {isLoading && !hasError && !needsPlayTap && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/55 px-6 text-center"
              >
                <Loader2 className="mb-3 h-10 w-10 animate-spin text-[#e01b24]" aria-hidden="true" />
                <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.14em] text-[#ede6e2]">
                  Loading {displayTitle}
                </p>
                <p className="mt-1 text-sm text-[#b8aea8]">Streaming video and original audio…</p>
              </div>
            )}

            {/* Autoplay-with-Sound Fallback Button (when browser blocks unmuted autoplay) */}
            {needsPlayTap && !hasError && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/65 px-6 text-center">
                <button
                  type="button"
                  onClick={handlePlayWithSound}
                  className="inline-flex min-h-[52px] items-center justify-center gap-3 border border-[#e01b24] bg-[#8f0c14] px-7 py-3 font-[family-name:var(--font-display)] text-sm font-bold tracking-[0.16em] text-white shadow-[0_0_32px_rgba(224,27,36,0.45)] transition-colors hover:bg-[#b5121b] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
                >
                  <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                  <span>Play with Sound</span>
                </button>
                <p className="mt-3 text-sm text-[#c8beb9]">
                  Tap to start {displayTitle} with original audio.
                </p>
              </div>
            )}

            {/* Graceful Error State */}
            {hasError && (
              <div
                role="alert"
                className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#070304]/95 px-6 text-center"
              >
                <AlertCircle className="mb-3 h-10 w-10 text-[#e01b24]" aria-hidden="true" />
                <p className="font-[family-name:var(--font-display)] text-base font-semibold tracking-[0.1em] text-[#ede6e2]">
                  Unable to load {displayTitle}
                </p>
                <p className="mt-2 max-w-md text-sm text-[#b8aea8]">
                  The video stream could not be reached right now. Check your connection and try again.
                </p>
                <button
                  type="button"
                  onClick={handleRetryVideo}
                  className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#c9202a] bg-[#8f0c14] px-6 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.16em] text-white transition-colors hover:bg-[#b8141e] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Try Again</span>
                </button>
              </div>
            )}
          </>
        ) : door.videoKind === 'mp4' && useFallbackEmbed && door.fallbackEmbedUrl ? (
          <div className="flex h-full w-full items-center justify-center p-2 sm:p-4">
            <iframe
              src={door.fallbackEmbedUrl}
              title={`${door.numeral} — ${displayTitle}`}
              className="h-full w-full max-w-[540px] border-0 bg-black"
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : (
          <iframe
            src={door.videoUrl}
            title={`${door.numeral} — ${displayTitle}`}
            className="h-full w-full border-0 bg-black"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}

        {/* Brief cinematic double-door veil parting on open (non-blocking pointer events) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex overflow-hidden">
          <div className="animate-veil-left h-full w-1/2 bg-gradient-to-r from-[#040203] via-[#0c0405] to-[#1a0507] border-r border-[#5e090f]/40" />
          <div className="animate-veil-right h-full w-1/2 bg-gradient-to-l from-[#040203] via-[#0c0405] to-[#1a0507] border-l border-[#5e090f]/40" />
        </div>
      </div>
    </div>
  );
}
