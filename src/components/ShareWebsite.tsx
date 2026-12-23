import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Share2, X } from 'lucide-react';

const SHARE_TITLE = 'THE UNKNOWN';
const SHARE_MESSAGE = 'Explore THE UNKNOWN. Enter if you dare!';

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ShareWebsiteButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setShareUrl(window.location.href);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const getCurrentUrl = () => (typeof window !== 'undefined' ? window.location.href : shareUrl);

  const handleCopyLink = useCallback(async () => {
    const url = getCurrentUrl();
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopied(true);
      setFeedback('Link copied to clipboard.');
      window.setTimeout(() => {
        setCopied(false);
      }, 2400);
    } else {
      setFeedback('Copy the link shown below.');
    }
  }, [shareUrl]);

  const handleNativeShare = useCallback(async () => {
    const url = getCurrentUrl();
    setShareUrl(url);
    setFeedback(null);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: SHARE_TITLE,
          text: SHARE_MESSAGE,
          url,
        });
        return;
      } catch (err) {
        // Ignore user cancel; open fallback panel only if share API fails unexpectedly
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    setIsOpen(true);
  }, [shareUrl]);

  const currentUrl = getCurrentUrl();
  const encodedUrl = encodeURIComponent(currentUrl);
  const encodedText = encodeURIComponent(`${SHARE_TITLE} — ${SHARE_MESSAGE}`);

  const appLinks = [
    {
      name: 'WhatsApp',
      href: `https://api.whatsapp.com/send?text=${encodedText}%20${encodedUrl}`,
    },
    {
      name: 'Messenger',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      name: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
    },
    {
      name: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    },
  ];

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <>
      <div className="inline-flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleNativeShare}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap border border-[#9e141c] bg-[#6e090f]/85 px-5 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#fff3f3] shadow-[0_0_20px_rgba(165,12,20,0.28)] transition-all duration-200 hover:bg-[#9e141c] hover:border-[#e01b24] hover:shadow-[0_0_26px_rgba(224,27,36,0.45)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
        >
          <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Share Website</span>
        </button>

        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap border border-[#42181d] bg-[#0e0607]/90 px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#e2d7d3] transition-colors duration-200 hover:border-[#9e141c] hover:text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 shrink-0 text-[#e01b24]" aria-hidden="true" />
              <span>Link Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 shrink-0 text-[#b8aea8]" aria-hidden="true" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>

      {/* Inline confirmation notice when copied directly */}
      {copied && !isOpen && (
        <p role="status" aria-live="polite" className="mt-2.5 text-sm tracking-[0.04em] text-[#e6c6c8]">
          Link copied. Share it if you dare.
        </p>
      )}

      {/* Fallback Share Modal (for desktop & non-Web-Share browsers) */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share THE UNKNOWN"
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-[2147482000] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md border border-[#5e171d] bg-[#0a0506] p-6 shadow-[0_28px_80px_rgba(0,0,0,0.95)]"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#2c1013] pb-4">
              <div>
                <h2 className="blood-title font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.16em]">
                  {SHARE_TITLE}
                </h2>
                <p className="mt-1 text-base text-[#b8aea8]">{SHARE_MESSAGE}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close share dialog"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-[#3d161a] bg-[#130809] text-[#dfd5d1] transition-colors hover:border-[#b51822] hover:text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Copyable Current URL Field */}
            <div className="mt-5">
              <label htmlFor="share-website-url" className="block text-xs tracking-[0.14em] text-[#a39491]">
                Website Link
              </label>
              <div className="mt-2 flex items-stretch gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 border border-[#3a161a] bg-[#050303] px-3 py-2.5">
                  <Link2 className="h-4 w-4 shrink-0 text-[#9e141c]" aria-hidden="true" />
                  <input
                    id="share-website-url"
                    type="text"
                    readOnly
                    value={currentUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full min-w-0 bg-transparent text-sm text-[#e8dfdb] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap border border-[#c9202a] bg-[#8f0c14] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.12em] text-white transition-colors hover:bg-[#b5121b] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4d57]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              {feedback && (
                <p role="status" aria-live="polite" className="mt-2 text-sm text-[#e4c2c5]">
                  {feedback}
                </p>
              )}
            </div>

            {/* Sharing Apps */}
            <div className="mt-5">
              <p className="text-xs tracking-[0.14em] text-[#a39491]">Share via</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                {appLinks.map((app) => (
                  <a
                    key={app.name}
                    href={app.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center justify-center border border-[#3a161a] bg-[#120809] px-3 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.12em] text-[#e8dfdb] transition-colors hover:border-[#b51822] hover:bg-[#1e0b0d] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
                  >
                    {app.name}
                  </a>
                ))}
              </div>
            </div>

            {canUseNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 border border-[#5e171d] bg-[#19080a] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#f2e8e4] transition-colors hover:border-[#c9202a] cursor-pointer"
              >
                <Share2 className="h-4 w-4 text-[#e01b24]" aria-hidden="true" />
                <span>Open Device Share Menu</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
