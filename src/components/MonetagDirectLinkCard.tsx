import { memo } from 'react';
import { ExternalLink } from 'lucide-react';

export const MONETAG_DIRECT_LINK_URL = 'https://uplcm.com/4/12586149';

/**
 * Single non-duplicated Monetag Direct Link ad placement.
 * Opens strictly on user click in a new browser tab with zero auto-redirect or popups.
 */
export const MonetagDirectLinkCard = memo(function MonetagDirectLinkCard() {
  return (
    <section
      aria-label="Featured sponsored partner"
      className="relative z-10 mx-auto mt-10 w-full max-w-[1440px] px-5 sm:px-8 lg:px-10"
    >
      <a
        href={MONETAG_DIRECT_LINK_URL}
        target="_blank"
        rel="noopener noreferrer sponsored"
        referrerPolicy="no-referrer-when-downgrade"
        className="group flex w-full flex-col items-start justify-between gap-4 border border-[#4a161b]/85 bg-[#0d0607]/95 px-5 py-4 shadow-[0_12px_36px_rgba(0,0,0,0.65)] transition-colors duration-200 hover:border-[#c9202a] hover:bg-[#16080a] sm:flex-row sm:items-center sm:px-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e01b24]"
      >
        <div className="min-w-0 text-left">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a39491]">
            Sponsored Partner
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.08em] text-[#ece2de] group-hover:text-white sm:text-base">
            Explore Featured Offer in a New Tab
          </p>
        </div>
        <span className="inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap border border-[#c9202a]/80 bg-[#7f1119] px-5 py-2 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.14em] text-[#fff6f6] transition-colors group-hover:bg-[#a61621]">
          <span>Open Offer</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      </a>
    </section>
  );
});
