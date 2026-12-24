import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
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
        playPromise.catch(() => {
          // If browser blocks immediate unmuted playback for any reason, user can press play in controls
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

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${door.numeral}: ${door.title}`}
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
            {door.title}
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
        {door.videoKind === 'mp4' && !useFallbackEmbed ? (
          <video
            ref={videoRef}
            src={door.videoUrl}
            poster={door.image}
            controls
            controlsList="nodownload"
            disablePictureInPicture
            autoPlay
            playsInline
            preload="auto"
            onError={() => setUseFallbackEmbed(true)}
            className="h-full w-full max-h-full max-w-full bg-black object-contain focus:outline-none"
          >
            Your browser does not support embedded video playback.
          </video>
        ) : door.videoKind === 'mp4' && useFallbackEmbed && door.fallbackEmbedUrl ? (
          <div className="flex h-full w-full items-center justify-center p-2 sm:p-4">
            <iframe
              src={door.fallbackEmbedUrl}
              title={`${door.numeral} — ${door.title}`}
              className="h-full w-full max-w-[540px] border-0 bg-black"
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : (
          <iframe
            src={door.videoUrl}
            title={`${door.numeral} — ${door.title}`}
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
