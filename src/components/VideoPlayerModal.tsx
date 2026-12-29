import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { HauntedDoor } from '../data/doors';
import {
  checkYouTubeEmbedAvailability,
  getYouTubePlayerErrorMessage,
  parseYouTubeUrl,
} from '../utils/youtube';
import { VAST_AD_URL } from '../utils/vast';
import { VastPreRollPlayer } from './VastPreRollPlayer';

interface VideoPlayerModalProps {
  door: HauntedDoor;
  onClose: () => void;
}

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type WebKitVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type OrientationLockable = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

function getFullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

function tryLockLandscape(): void {
  try {
    const orientation = window.screen?.orientation as OrientationLockable | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      orientation.lock('landscape').catch(() => {
        // Orientation lock requires fullscreen + supported mobile browser; fail silently otherwise
      });
    }
  } catch {
    // Unsupported browser
  }
}

function tryUnlockOrientation(): void {
  try {
    const orientation = window.screen?.orientation as OrientationLockable | undefined;
    if (orientation && typeof orientation.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // Unsupported browser
  }
}

export function VideoPlayerModal({ door, onClose }: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [useFallbackEmbed, setUseFallbackEmbed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [youtubeUnavailableReason, setYoutubeUnavailableReason] = useState<string | null>(null);
  const [youtubeChecking, setYoutubeChecking] = useState(false);
  const [youtubeRetryKey, setYoutubeRetryKey] = useState(0);
  const [preRollDone, setPreRollDone] = useState(false);

  const handlePreRollComplete = useCallback(() => {
    setPreRollDone(true);
  }, []);

  // Automatically detect YouTube watch / youtu.be / Shorts / live / embed URLs
  // so they are NEVER accidentally passed to an HTML5 <video> element as an MP4.
  const youtubePrimary = useMemo(() => parseYouTubeUrl(door.videoUrl), [door.videoUrl]);
  const youtubeFallback = useMemo(
    () => (door.fallbackEmbedUrl ? parseYouTubeUrl(door.fallbackEmbedUrl) : null),
    [door.fallbackEmbedUrl],
  );
  const activeYouTube = youtubePrimary || (useFallbackEmbed ? youtubeFallback : null);
  const isYouTubePlayback = Boolean(activeYouTube);
  const isHtml5Video =
    !youtubePrimary && (door.videoKind === 'mp4' || door.videoKind === 'webm');

  const [isLoading, setIsLoading] = useState(
    !youtubePrimary && door.videoKind === 'webm',
  );
  const [hasError, setHasError] = useState(false);
  const [needsPlayTap, setNeedsPlayTap] = useState(false);

  const displayTitle = door.videoTitle || door.title;
  const embedSrc = activeYouTube ? activeYouTube.embedUrl : door.videoUrl;

  // Verify YouTube availability via official oEmbed endpoint & listen to IFrame Player error messages
  useEffect(() => {
    if (!activeYouTube) {
      setYoutubeUnavailableReason(null);
      setYoutubeChecking(false);
      return;
    }

    const controller = new AbortController();
    setYoutubeUnavailableReason(null);
    setYoutubeChecking(true);

    void checkYouTubeEmbedAvailability(activeYouTube.watchUrl, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setYoutubeChecking(false);
        if (result.status === 'unavailable' || result.status === 'restricted') {
          setYoutubeUnavailableReason(result.reason);
        }
      },
    );

    const handlePlayerMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== 'string' ||
        (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com'))
      ) {
        return;
      }
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && data.event === 'onError' && typeof data.info === 'number') {
          setYoutubeChecking(false);
          setYoutubeUnavailableReason(getYouTubePlayerErrorMessage(data.info));
        }
      } catch {
        // Ignore non-JSON postMessage payloads
      }
    };

    window.addEventListener('message', handlePlayerMessage);
    return () => {
      controller.abort();
      window.removeEventListener('message', handlePlayerMessage);
    };
  }, [activeYouTube, youtubeRetryKey]);

  const exitAnyFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    const video = videoRef.current as WebKitVideoElement | null;

    if (video?.webkitDisplayingFullscreen && typeof video.webkitExitFullscreen === 'function') {
      try {
        video.webkitExitFullscreen();
      } catch {
        // Ignore
      }
    }

    if (getFullscreenElement()) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else if (doc.mozCancelFullScreen) {
          await doc.mozCancelFullScreen();
        } else if (doc.msExitFullscreen) {
          await doc.msExitFullscreen();
        }
      } catch {
        // Ignore
      }
    }

    tryUnlockOrientation();
  }, []);

  // Lock background scroll, handle Escape, sync fullscreen & native iOS video fullscreen events
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (getFullscreenElement()) {
          void exitAnyFullscreen();
        } else {
          onClose();
        }
      }
    };

    const handleFullscreenChange = () => {
      const active = Boolean(getFullscreenElement());
      setIsFullscreen(active);
      if (active) {
        tryLockLandscape();
      } else {
        tryUnlockOrientation();
      }
    };

    const video = videoRef.current as WebKitVideoElement | null;
    const handleWebKitBeginFullscreen = () => {
      setIsFullscreen(true);
      tryLockLandscape();
    };
    const handleWebKitEndFullscreen = () => {
      setIsFullscreen(false);
      tryUnlockOrientation();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    if (video && preRollDone) {
      video.addEventListener('webkitbeginfullscreen', handleWebKitBeginFullscreen);
      video.addEventListener('webkitendfullscreen', handleWebKitEndFullscreen);

      // Ensure HTML5 video starts unmuted with full volume right after pre-roll finishes or fails
      video.muted = false;
      video.volume = 1;
      const playPromise = video.play();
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
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
      if (video) {
        video.removeEventListener('webkitbeginfullscreen', handleWebKitBeginFullscreen);
        video.removeEventListener('webkitendfullscreen', handleWebKitEndFullscreen);
      }
      void exitAnyFullscreen();
    };
  }, [exitAnyFullscreen, onClose, preRollDone]);

  const handleToggleFullscreen = async () => {
    const video = videoRef.current as WebKitVideoElement | null;

    if (isFullscreen || getFullscreenElement() || video?.webkitDisplayingFullscreen) {
      await exitAnyFullscreen();
      return;
    }

    // 1. iPhone Safari native fullscreen for HTML5 <video> elements
    if (isHtml5Video && !useFallbackEmbed && video) {
      const container = containerRef.current as FullscreenElement | null;
      const supportsContainerFullscreen = Boolean(
        container?.requestFullscreen ||
          container?.webkitRequestFullscreen ||
          container?.mozRequestFullScreen ||
          container?.msRequestFullscreen,
      );

      // Prefer native iOS video fullscreen when standard element fullscreen is unavailable
      if (!supportsContainerFullscreen && typeof video.webkitEnterFullscreen === 'function') {
        try {
          video.webkitEnterFullscreen();
          return;
        } catch {
          // Fall through to standard attempts
        }
      }

      const target = (video as unknown as FullscreenElement) || container;
      if (target) {
        try {
          if (target.requestFullscreen) {
            await target.requestFullscreen();
            tryLockLandscape();
            return;
          }
          if (target.webkitRequestFullscreen) {
            await target.webkitRequestFullscreen();
            tryLockLandscape();
            return;
          }
          if (target.mozRequestFullScreen) {
            await target.mozRequestFullScreen();
            tryLockLandscape();
            return;
          }
          if (target.msRequestFullscreen) {
            await target.msRequestFullscreen();
            tryLockLandscape();
            return;
          }
        } catch {
          // Try native iOS fallback below
        }
      }

      if (typeof video.webkitEnterFullscreen === 'function') {
        try {
          video.webkitEnterFullscreen();
        } catch {
          // Unsupported
        }
      }
      return;
    }

    // 2. Standard cross-browser fullscreen for YouTube / embedded iframes (Android, Desktop, iPad)
    const target = (containerRef.current || iframeRef.current) as FullscreenElement | null;
    if (!target) return;

    try {
      if (target.requestFullscreen) {
        await target.requestFullscreen();
        tryLockLandscape();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
        tryLockLandscape();
      } else if (target.mozRequestFullScreen) {
        await target.mozRequestFullScreen();
        tryLockLandscape();
      } else if (target.msRequestFullscreen) {
        await target.msRequestFullscreen();
        tryLockLandscape();
      } else if (iframeRef.current) {
        const frame = iframeRef.current as unknown as FullscreenElement;
        if (frame.requestFullscreen) {
          await frame.requestFullscreen();
          tryLockLandscape();
        } else if (frame.webkitRequestFullscreen) {
          await frame.webkitRequestFullscreen();
          tryLockLandscape();
        }
      }
    } catch {
      // If container fullscreen is blocked, YouTube's built-in fullscreen button remains active inside the iframe
    }
  };

  const handleClose = async () => {
    await exitAnyFullscreen();
    onClose();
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
      className="animate-player-in fixed inset-0 z-[2147483000] flex h-dvh w-screen flex-col bg-[#020102] text-[#ece6e2]"
    >
      {/* Top Player Control Bar */}
      <div className="relative z-20 flex min-h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#3a1216]/80 bg-[#080405]/95 px-3 py-2 sm:h-16 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="font-[family-name:var(--font-display)] text-xs sm:text-sm font-bold tracking-[0.14em] text-[#c9141e] whitespace-nowrap shrink-0">
            {door.numeral}
          </span>
          <span aria-hidden="true" className="hidden text-[#5e4d4f] sm:inline">
            /
          </span>
          <span className="font-[family-name:var(--font-display)] text-xs sm:text-sm font-semibold tracking-[0.06em] text-[#ede6e2] truncate">
            {displayTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {activeYouTube && (
            <a
              href={activeYouTube.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open this video on YouTube"
              className="hidden sm:inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap border border-[#4f1d22] bg-[#140709] px-3.5 py-2 font-[family-name:var(--font-display)] text-[11px] font-semibold tracking-[0.12em] text-[#e8dcd7] transition-colors hover:border-[#c9202a] hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#e04850]" aria-hidden="true" />
              <span>Open on YouTube</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Watch video in fullscreen'}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap border border-[#6e2128] bg-[#19080b] px-3 sm:px-4 py-2 font-[family-name:var(--font-display)] text-[11px] sm:text-xs font-semibold tracking-[0.12em] text-[#f2e8e4] transition-colors hover:border-[#d1202b] hover:bg-[#2a0c10] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 shrink-0 text-[#e01b24]" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4 shrink-0 text-[#e01b24]" aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleClose()}
            aria-label="Close video player and return to the five doors"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap border border-[#c9202a] bg-[#8f0c14] px-3 sm:px-4 py-2 font-[family-name:var(--font-display)] text-[11px] sm:text-xs font-bold tracking-[0.16em] text-white transition-colors hover:bg-[#b8141e] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>CLOSE</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Embedded Video Stage (supports portrait & landscape rotation) */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {!preRollDone ? (
          <VastPreRollPlayer vastUrl={VAST_AD_URL} onComplete={handlePreRollComplete} />
        ) : isHtml5Video && !useFallbackEmbed ? (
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
        ) : isYouTubePlayback && activeYouTube ? (
          <div className="relative flex h-full w-full items-center justify-center bg-black p-2 sm:p-4">
            {youtubeUnavailableReason ? (
              <div
                role="alert"
                className="flex max-w-lg flex-col items-center justify-center border border-[#6e1c24] bg-[#0d0506]/95 px-6 py-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.9)]"
              >
                <AlertCircle className="mb-3 h-10 w-10 text-[#e01b24]" aria-hidden="true" />
                <p className="font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.1em] text-[#f5ece8]">
                  Video Unavailable
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#c9beb8]">
                  {youtubeUnavailableReason}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={activeYouTube.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#e01b24] bg-[#8f0c14] px-6 py-2.5 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#b8141e]"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Open on YouTube</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setYoutubeRetryKey((k) => k + 1)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#5f1e24] bg-[#1a080b] px-5 py-2.5 font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.14em] text-[#e8dcd7] transition-colors hover:border-[#c9202a] cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Try Again</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={
                  activeYouTube.isShort
                    ? 'relative aspect-[9/16] h-full max-h-full max-w-full bg-black'
                    : 'relative aspect-video w-full max-h-full max-w-full bg-black'
                }
              >
                <iframe
                  key={`${activeYouTube.videoId}-${youtubeRetryKey}`}
                  ref={iframeRef}
                  src={activeYouTube.embedUrl}
                  title={`${door.numeral} — ${displayTitle}`}
                  className="absolute inset-0 h-full w-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  loading="eager"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
                {youtubeChecking && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 border border-[#5a1c22] bg-black/75 px-2.5 py-1 text-[11px] text-[#e4d7d2]"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e04850]" aria-hidden="true" />
                    <span>Checking YouTube availability…</span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-black">
            <div className="relative aspect-video w-full max-h-full max-w-full">
              <iframe
                ref={iframeRef}
                src={embedSrc}
                title={`${door.numeral} — ${displayTitle}`}
                className="absolute inset-0 h-full w-full border-0 bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          </div>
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
