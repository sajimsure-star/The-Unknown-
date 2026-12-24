import { memo, useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';

export const SMARTLINK_URL = 'https://araplhn.org/4/3f19f7bbec6ed8e544e00ece23258a05';
export const REFERRAL_URL = 'https://beta.publishers.adsterra.com/referral/PTWCTKeyXZ';
const REFERRAL_BANNER_SRC = 'https://landings-cdn.adsterratech.com/referralBanners/gif/120x150_adsterra_reff.gif';
const NATIVE_BANNER_SRC = 'https://bauval.org/21/9ce3227e81b98454e90bb6032acc4b35';
const NATIVE_BANNER_CONTAINER_ID = 'container-9ce3227e81b98454e90bb6032acc4b35';

interface BannerUnitConfig {
  id: string;
  key: string;
  width: number;
  height: number;
  src: string;
  label: string;
}

export const ADSTERRA_BANNERS: Record<string, BannerUnitConfig> = {
  leaderboard: {
    id: 'banner-728x90',
    key: '9ed82ea9733eea459f737fcb43292080',
    width: 728,
    height: 90,
    src: 'https://bauval.org/22/9ed82ea9733eea459f737fcb43292080',
    label: '728 × 90',
  },
  fullBanner: {
    id: 'banner-468x60',
    key: 'e30e0a0bcb30fade56d9c876f7a34f9a',
    width: 468,
    height: 60,
    src: 'https://bauval.org/22/e30e0a0bcb30fade56d9c876f7a34f9a',
    label: '468 × 60',
  },
  mobileBanner: {
    id: 'banner-320x50',
    key: '837bd8d95182ffedc35df350d5f96d31',
    width: 320,
    height: 50,
    src: 'https://bauval.org/22/837bd8d95182ffedc35df350d5f96d31',
    label: '320 × 50',
  },
  mediumRectangle: {
    id: 'banner-300x250',
    key: 'd6b892575283d8d6090e9b82a8137f64',
    width: 300,
    height: 250,
    src: 'https://bauval.org/22/d6b892575283d8d6090e9b82a8137f64',
    label: '300 × 250',
  },
  skyscraper: {
    id: 'banner-160x300',
    key: '423c6283ca1400b52db7fae337bff2c4',
    width: 160,
    height: 300,
    src: 'https://bauval.org/22/423c6283ca1400b52db7fae337bff2c4',
    label: '160 × 300',
  },
  wideSkyscraper: {
    id: 'banner-160x600',
    key: 'bf0c46e3ead318a3ee2f2ac4e4b2ac1e',
    width: 160,
    height: 600,
    src: 'https://bauval.org/22/bf0c46e3ead318a3ee2f2ac4e4b2ac1e',
    label: '160 × 600',
  },
};

function buildBannerDocument(unit: BannerUnitConfig): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer-when-downgrade" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: ${unit.width}px;
        height: ${unit.height}px;
        overflow: hidden;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${unit.key}',
        'format' : 'iframe',
        'height' : ${unit.height},
        'width' : ${unit.width},
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="${unit.src}"></script>
  </body>
</html>`;
}

// Tracks banner keys already initialized in this page session to avoid duplicate execution.
const initializedBanners = new Set<string>();

/**
 * Renders a single Adsterra banner inside its own isolated same-origin iframe.
 * Using document.open/write/close on an about:blank iframe preserves the parent origin
 * and referrer (unlike about:srcdoc), gives each banner its own isolated `atOptions`,
 * allows Adsterra's synchronous `document.write()` calls to work cleanly inside React,
 * and ensures each unit executes strictly once without interfering with the rest of the site.
 */
const AdsterraBannerFrame = memo(function AdsterraBannerFrame({ unit }: { unit: BannerUnitConfig }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    if (iframe.dataset.adsterraLoaded === 'true') return;

    const html = buildBannerDocument(unit);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.dataset.adsterraLoaded = 'true';
        initializedBanners.add(unit.key);
        return;
      }
    } catch {
      // Fall back to srcDoc only if contentDocument access is restricted
    }

    iframe.srcdoc = html;
    iframe.dataset.adsterraLoaded = 'true';
    initializedBanners.add(unit.key);
  }, [unit]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const updateScale = () => {
      const availableWidth = el.clientWidth;
      if (availableWidth > 0 && availableWidth < unit.width) {
        setScale(availableWidth / unit.width);
      } else {
        setScale(1);
      }
    };

    updateScale();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateScale);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [unit.width]);

  return (
    <div className="flex w-full flex-col items-center">
      <div
        ref={wrapperRef}
        className="relative flex w-full justify-center overflow-hidden"
        style={{ height: `${Math.round(unit.height * scale)}px` }}
      >
        <div
          className="origin-top"
          style={{
            width: `${unit.width}px`,
            height: `${unit.height}px`,
            transform: scale < 1 ? `scale(${scale})` : undefined,
          }}
        >
          <iframe
            ref={iframeRef}
            id={unit.id}
            title={`Advertisement ${unit.label}`}
            data-adsterra-banner={unit.key}
            width={unit.width}
            height={unit.height}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
            className="block border-0 bg-transparent overflow-hidden"
          />
        </div>
      </div>
    </div>
  );
});

// Module-level guard guarantees the Native Banner script is injected strictly once per page load.
let nativeBannerScriptInjected = false;

export const AdsterraNativeBanner = memo(function AdsterraNativeBanner() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (nativeBannerScriptInjected) return;
    const host = hostRef.current;
    if (!host) return;

    const existing = document.querySelector(`script[src="${NATIVE_BANNER_SRC}"]`);
    if (existing) {
      nativeBannerScriptInjected = true;
      return;
    }

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('fetchpriority', 'high');
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('data-adsterra-unit', 'native-banner');
    script.referrerPolicy = 'no-referrer-when-downgrade';
    script.src = NATIVE_BANNER_SRC;
    script.onerror = () => {
      // Keep error silent in UI; never show fake ads when network blocks or fails to fill
    };
    host.appendChild(script);
    nativeBannerScriptInjected = true;
  }, []);

  return (
    <div
      ref={hostRef}
      data-adsterra-slot="native-banner"
      className="w-full min-h-0 overflow-hidden empty:hidden"
    >
      <div id={NATIVE_BANNER_CONTAINER_ID} className="w-full" />
    </div>
  );
});

export const SponsoredLinkCard = memo(function SponsoredLinkCard({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <a
        href={SMARTLINK_URL}
        target="_blank"
        rel="noopener sponsored"
        referrerPolicy="no-referrer-when-downgrade"
        className="inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap border border-[#4a181e] bg-[#110708] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.12em] text-[#e6dbd7] transition-colors hover:border-[#b51822] hover:bg-[#1e0a0d] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
      >
        <span>Sponsored Link</span>
        <ExternalLink className="h-3.5 w-3.5 text-[#c9141e]" aria-hidden="true" />
      </a>
    );
  }

  return (
    <a
      href={SMARTLINK_URL}
      target="_blank"
      rel="noopener sponsored"
      referrerPolicy="no-referrer-when-downgrade"
      className="group flex w-full items-center justify-between gap-4 border border-[#4a161b]/80 bg-[#0d0607]/95 px-5 py-4 transition-colors duration-200 hover:border-[#b51822] hover:bg-[#16080a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
    >
      <div className="min-w-0 text-left">
        <p className="text-xs tracking-[0.16em] text-[#a39491]">Sponsored Link</p>
        <p className="mt-1 font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#ece2de] group-hover:text-white">
          Discover More Dark Experiences
        </p>
      </div>
      <span className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap border border-[#8f0c14] bg-[#6e090f]/80 px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold tracking-[0.14em] text-[#fff2f2] transition-colors group-hover:bg-[#9e141c]">
        <span>Visit</span>
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </a>
  );
});

export const AdsterraReferralBanner = memo(function AdsterraReferralBanner() {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <a
      href={REFERRAL_URL}
      target="_blank"
      rel="noopener sponsored"
      referrerPolicy="no-referrer-when-downgrade"
      aria-label="Join Adsterra referral program (opens in a new tab)"
      className="group inline-flex flex-col items-center gap-2.5 border border-[#4a161b]/80 bg-[#0d0607]/95 p-3 transition-colors duration-200 hover:border-[#b51822] hover:bg-[#16080a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
    >
      <div className="relative h-[150px] w-[120px] overflow-hidden bg-[#080506]">
        {imageFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center border border-[#5e171d] bg-gradient-to-b from-[#1a0709] via-[#0d0506] to-[#080405] px-2 text-center">
            <span className="font-[family-name:var(--font-display)] text-xs font-bold tracking-[0.1em] text-[#e01b24]">
              ADSTERRA
            </span>
            <span className="mt-2 text-xs leading-snug text-[#ded3cf]">
              Join the Publisher Network
            </span>
          </div>
        ) : (
          <img
            src={REFERRAL_BANNER_SRC}
            alt="Join Adsterra"
            width={120}
            height={150}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="block h-[150px] w-[120px] object-contain"
          />
        )}
      </div>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-[family-name:var(--font-display)] text-[11px] font-semibold tracking-[0.12em] text-[#e6dbd7] transition-colors group-hover:text-white">
        <span>Join Adsterra</span>
        <ExternalLink className="h-3 w-3 text-[#c9141e]" aria-hidden="true" />
      </span>
    </a>
  );
});

/**
 * Organized, memoized, non-overlapping responsive Adsterra showcase holding:
 * - Native Banner (container-9ce3227e81b98454e90bb6032acc4b35)
 * - Smartlink Sponsored Link placements
 * - All 6 isolated banner sizes (728x90, 468x60, 320x50, 300x250, 160x300, 160x600)
 *
 * Popunder (abscloud.org/1/...) and Social Bar (bauval.org/14/...) are loaded once
 * directly in index.html (<head> and before </body>) with data-cfasync="false".
 */
export const AdsterraSection = memo(function AdsterraSection() {
  return (
    <section
      aria-label="Sponsored advertisements"
      className="relative z-10 mx-auto mt-14 w-full max-w-[1440px] border-t border-[#2d1014]/70 px-5 pt-10 pb-8 sm:px-8 lg:px-10"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <span className="text-xs tracking-[0.18em] text-[#9b8e8a]">
          Advertisement
        </span>
        <SponsoredLinkCard compact />
      </div>

      {/* Top Leaderboard Banner (728x90) */}
      <div className="mb-8 flex justify-center border border-[#240e11]/80 bg-[#080506]/75 p-3">
        <AdsterraBannerFrame unit={ADSTERRA_BANNERS.leaderboard} />
      </div>

      {/* Native Banner Area (kept measurable at full width; frames itself when Adsterra populates it) */}
      <div className="mb-0 has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:mb-8 has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:border has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:border-[#240e11]/70 has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:bg-[#080506]/65 has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:p-3 sm:has-[#container-9ce3227e81b98454e90bb6032acc4b35:not(:empty)]:p-4">
        <AdsterraNativeBanner />
      </div>

      {/* Responsive Multi-Size Banner Layout (Remaining 5 banner units + Smartlink card) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        {/* Primary column: 300x250 + 468x60 + 320x50 + Sponsored Link */}
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col items-center gap-6 border border-[#240e11]/80 bg-[#080506]/75 p-4 sm:flex-row sm:items-center sm:justify-around">
            <div className="w-full max-w-[300px] shrink-0">
              <AdsterraBannerFrame unit={ADSTERRA_BANNERS.mediumRectangle} />
            </div>

            <div className="flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-5">
              <div className="w-full max-w-[468px]">
                <AdsterraBannerFrame unit={ADSTERRA_BANNERS.fullBanner} />
              </div>
              <div className="w-full max-w-[320px]">
                <AdsterraBannerFrame unit={ADSTERRA_BANNERS.mobileBanner} />
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-stretch">
            <div className="flex flex-1 min-w-0">
              <SponsoredLinkCard />
            </div>
            <div className="flex shrink-0 justify-center">
              <AdsterraReferralBanner />
            </div>
          </div>
        </div>

        {/* Side skyscraper pair: side-by-side on mobile/tablet/desktop for balanced height */}
        <div className="grid grid-cols-2 items-start justify-items-center gap-4 sm:gap-5 lg:flex lg:items-start">
          <div className="flex w-full max-w-[192px] items-center justify-center border border-[#240e11]/80 bg-[#080506]/75 p-3 sm:p-4">
            <AdsterraBannerFrame unit={ADSTERRA_BANNERS.skyscraper} />
          </div>

          <div className="flex w-full max-w-[192px] items-center justify-center border border-[#240e11]/80 bg-[#080506]/75 p-3 sm:p-4">
            <AdsterraBannerFrame unit={ADSTERRA_BANNERS.wideSkyscraper} />
          </div>
        </div>
      </div>
    </section>
  );
});
