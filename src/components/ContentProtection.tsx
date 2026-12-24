import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

interface SecureWebViewBridge {
  enableSecureScreen?: () => void;
  setSecureFlag?: (enabled: boolean) => void;
  setFlagSecure?: (enabled: boolean) => void;
}

declare global {
  interface Window {
    Android?: SecureWebViewBridge;
    AndroidBridge?: SecureWebViewBridge;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
    return true;
  }
  return false;
}

function tryEnableNativeFlagSecure(): void {
  try {
    const bridges = [window.Android, window.AndroidBridge];
    for (const bridge of bridges) {
      if (!bridge) continue;
      if (typeof bridge.enableSecureScreen === 'function') {
        bridge.enableSecureScreen();
      } else if (typeof bridge.setFlagSecure === 'function') {
        bridge.setFlagSecure(true);
      } else if (typeof bridge.setSecureFlag === 'function') {
        bridge.setSecureFlag(true);
      }
    }
  } catch {
    // Ignore when running outside a supporting Android WebView host
  }
}

/**
 * Client-side copy, drag, context-menu, shortcut, and best-effort visibility/screenshot
 * privacy shield for THE UNKNOWN.
 * Leaves input fields, forms, buttons, navigation, videos, audio, and Adsterra iframes usable.
 */
export function ContentProtection() {
  const [shieldActive, setShieldActive] = useState(false);

  useEffect(() => {
    tryEnableNativeFlagSecure();

    let hideTimer: number | null = null;

    const triggerTemporaryShield = (durationMs: number) => {
      setShieldActive(true);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          setShieldActive(false);
        }
        hideTimer = null;
      }, durationMs);
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    };

    const handleCopyOrCut = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    };

    const handleSelectStart = (event: Event) => {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    };

    const handleDragStart = (event: DragEvent) => {
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const modifier = event.ctrlKey || event.metaKey;

      // Best-effort PrintScreen handling on desktop browsers
      if (event.key === 'PrintScreen' || key === 'printscreen') {
        triggerTemporaryShield(1400);
        try {
          if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText('').catch(() => {});
          }
        } catch {
          // Clipboard write may be denied by browser policy
        }
        return;
      }

      // Block browser zoom shortcuts (Ctrl/Cmd + +, -, =, 0)
      if (
        modifier &&
        (key === '+' ||
          key === '-' ||
          key === '=' ||
          key === '_' ||
          key === '0' ||
          event.code === 'Equal' ||
          event.code === 'Minus' ||
          event.code === 'Digit0' ||
          event.code === 'NumpadAdd' ||
          event.code === 'NumpadSubtract' ||
          event.code === 'Numpad0')
      ) {
        event.preventDefault();
        return;
      }

      if (isEditableTarget(event.target)) return;

      // Block copy, cut, select-all, save, and print shortcuts outside form fields
      if (modifier && (key === 'c' || key === 'x' || key === 'a' || key === 's' || key === 'p')) {
        event.preventDefault();
      }
    };

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    };

    const handleGesture = (event: Event) => {
      event.preventDefault();
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    };

    let lastTouchEnd = 0;
    const handleTouchEnd = (event: TouchEvent) => {
      const now = Date.now();
      const target = event.target instanceof Element ? event.target : null;
      const isInteractive = Boolean(
        target?.closest('button, a, input, textarea, select, video, iframe'),
      );
      if (!isInteractive && event.touches.length === 0 && now - lastTouchEnd <= 300) {
        event.preventDefault();
      }
      lastTouchEnd = now;
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'PrintScreen') {
        triggerTemporaryShield(1400);
        try {
          if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText('').catch(() => {});
          }
        } catch {
          // Ignore clipboard permissions
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setShieldActive(true);
      } else if (hideTimer === null) {
        setShieldActive(false);
      }
    };

    const handleWindowBlur = () => {
      // Do not obscure the page when the user interacts with a video or ad iframe
      if (document.activeElement?.tagName === 'IFRAME') return;
      if (document.visibilityState === 'hidden') {
        setShieldActive(true);
      }
    };

    const handleWindowFocus = () => {
      if (document.visibilityState === 'visible' && hideTimer === null) {
        setShieldActive(false);
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    document.addEventListener('selectstart', handleSelectStart);
    document.addEventListener('dragstart', handleDragStart);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('gesturestart', handleGesture, { passive: false });
    document.addEventListener('gesturechange', handleGesture, { passive: false });
    document.addEventListener('gestureend', handleGesture, { passive: false });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: false });
    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
      document.removeEventListener('selectstart', handleSelectStart);
      document.removeEventListener('dragstart', handleDragStart);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('gesturestart', handleGesture);
      document.removeEventListener('gesturechange', handleGesture);
      document.removeEventListener('gestureend', handleGesture);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  if (!shieldActive) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2147483500] flex flex-col items-center justify-center bg-[#030203] px-6 text-center"
    >
      <ShieldAlert className="mb-3 h-10 w-10 text-[#b80f18]" />
      <p className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.2em] text-[#d9cfc9]">
        THE UNKNOWN
      </p>
      <p className="mt-2 text-sm text-[#9c908c]">
        Content protected while hidden.
      </p>
    </div>
  );
}
