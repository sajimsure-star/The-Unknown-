import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  Ticket,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import iphone17Img from '../assets/images/iphone_17_prize_1798261917367.jpg';
import oneplusImg from '../assets/images/oneplus_prize_1798261917425.jpg';
import {
  createDefaultLotteryConfig,
  fetchDrawHistory,
  fetchPaymentRequestByRef,
  formatLongCountdown,
  loadSavedRefCodesLocal,
  MAX_TICKETS_PER_ORDER,
  NAGAD_NUMBER,
  PRIZE_LABELS,
  submitCustomerDetails,
  submitPaymentRequest,
  subscribeLotteryConfig,
  syncServerTimeOffset,
  TICKET_PRICE_BDT,
  type DrawRecord,
  type LotteryConfig,
  type PaymentRequest,
} from '../services/lotteryService';

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function formatDateDisplay(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

function formatDateTimeDisplay(ms: number): string {
  try {
    return new Date(ms).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function LuckyDrawSection() {
  const [config, setConfig] = useState<LotteryConfig>(() => createDefaultLotteryConfig());
  const [configLoaded, setConfigLoaded] = useState(false);
  const [configExists, setConfigExists] = useState(false);
  const [configError, setConfigError] = useState('');

  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [serverNowMs, setServerNowMs] = useState(() => Date.now());

  const [drawHistory, setDrawHistory] = useState<DrawRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  // Buy Ticket Modal state
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [ticketQty, setTicketQty] = useState(1);
  const [nagadTxnId, setNagadTxnId] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [submittedReceipt, setSubmittedReceipt] = useState<PaymentRequest | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Check Ticket / Status Lookup state
  const [savedRefs, setSavedRefs] = useState<string[]>(() => loadSavedRefCodesLocal());
  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [activeRequest, setActiveRequest] = useState<PaymentRequest | null>(null);

  // Post-Approval Customer Details Form state
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerSubmitting, setCustomerSubmitting] = useState(false);
  const [customerError, setCustomerError] = useState('');
  const [customerSuccess, setCustomerSuccess] = useState(false);

  // Rules accordion
  const [rulesOpen, setRulesOpen] = useState(false);

  // Sync server clock offset once on mount & refresh periodically
  useEffect(() => {
    let active = true;
    const syncClock = async () => {
      const offset = await syncServerTimeOffset();
      if (active) {
        setServerOffsetMs(offset);
        setServerNowMs(Date.now() + offset);
      }
    };
    void syncClock();
    const resync = window.setInterval(syncClock, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(resync);
    };
  }, []);

  // 1-second ticker synchronized to server clock offset
  useEffect(() => {
    const id = window.setInterval(() => {
      setServerNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  // Live subscription to public non-PII lotteryConfig/current
  useEffect(() => {
    const unsub = subscribeLotteryConfig(
      (nextConfig, exists) => {
        setConfig(nextConfig);
        setConfigExists(exists);
        setConfigLoaded(true);
        setConfigError('');
      },
      () => {
        setConfigLoaded(true);
        setConfigError('Unable to load live draw status right now. Please refresh.');
      },
    );
    return () => unsub();
  }, []);

  // Fetch public verifiable draw history
  useEffect(() => {
    let active = true;
    const loadHistory = async () => {
      try {
        const list = await fetchDrawHistory(20);
        if (active) setDrawHistory(list);
      } catch {
        // Silently degrade if no draw history available yet
      } finally {
        if (active) setHistoryLoading(false);
      }
    };
    void loadHistory();
    return () => {
      active = false;
    };
  }, [config.winnerAnnounced, config.drawId]);

  const countdownTargetMs = useMemo(() => {
    return serverNowMs < config.startAtMs ? config.startAtMs : config.endAtMs;
  }, [serverNowMs, config.startAtMs, config.endAtMs]);

  const remainingMs = Math.max(0, countdownTargetMs - serverNowMs);
  const countdown = formatLongCountdown(remainingMs);
  const campaignEnded = serverNowMs >= config.endAtMs;
  const beforeStart = serverNowMs < config.startAtMs;
  const salesOpenNow =
    configExists &&
    config.salesEnabled &&
    config.legalVerified &&
    !config.winnerAnnounced &&
    !beforeStart &&
    !campaignEnded;

  const totalAmountBdt = ticketQty * TICKET_PRICE_BDT;

  const handleCopy = useCallback(async (text: string, key: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    }
  }, []);

  const handleOpenBuyModal = () => {
    setPaymentError('');
    setSubmittedReceipt(null);
    setBuyModalOpen(true);
  };

  const handleLookupRef = useCallback(async (refToFetch: string) => {
    const cleaned = refToFetch.trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Enter your payment reference code.');
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    setCustomerError('');
    setCustomerSuccess(false);
    try {
      const found = await fetchPaymentRequestByRef(cleaned);
      if (!found) {
        setActiveRequest(null);
        setLookupError('No payment request found for that reference code.');
      } else {
        setActiveRequest(found);
        setLookupInput(found.refCode);
        setSavedRefs(loadSavedRefCodesLocal());
      }
    } catch (error) {
      setActiveRequest(null);
      setLookupError(
        error instanceof Error ? error.message : 'Unable to check payment status right now.',
      );
    } finally {
      setLookupLoading(false);
    }
  }, []);

  // Automatically load the visitor's most recent saved reference code on mount
  useEffect(() => {
    if (savedRefs.length > 0 && !activeRequest) {
      void handleLookupRef(savedRefs[0]);
    }
    // Only run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmitPayment = async (event: FormEvent) => {
    event.preventDefault();
    setPaymentError('');

    if (!salesOpenNow) {
      setPaymentError('Ticket sales are not currently open.');
      return;
    }

    setSubmittingPayment(true);
    try {
      const receipt = await submitPaymentRequest({
        nagadTxnId,
        ticketQty,
      });
      setSubmittedReceipt(receipt);
      setNagadTxnId('');
      setActiveRequest(receipt);
      setLookupInput(receipt.refCode);
      setSavedRefs(loadSavedRefCodesLocal());
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : 'Payment submission failed. Please try again.',
      );
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleSubmitCustomerInfo = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeRequest || activeRequest.status !== 'approved' || activeRequest.customerSubmitted) {
      return;
    }
    setCustomerError('');
    setCustomerSubmitting(true);
    try {
      await submitCustomerDetails({
        refCode: activeRequest.refCode,
        fullName,
        mobileNumber,
        deliveryAddress,
      });
      setCustomerSuccess(true);
      setActiveRequest({ ...activeRequest, customerSubmitted: true });
      setFullName('');
      setMobileNumber('');
      setDeliveryAddress('');
    } catch (error) {
      setCustomerError(
        error instanceof Error ? error.message : 'Failed to save customer details.',
      );
    } finally {
      setCustomerSubmitting(false);
    }
  };

  const salesStatusText = useMemo(() => {
    if (!configLoaded) return 'Syncing official draw status...';
    if (config.winnerAnnounced) return 'Official draw completed — winner announced below.';
    if (!configExists || !config.legalVerified || !config.salesEnabled) {
      return 'Ticket sales are currently paused pending legal verification and official launch.';
    }
    if (beforeStart) return `Ticket sales open on ${formatDateDisplay(config.startAtMs)}.`;
    if (campaignEnded) return 'Campaign period ended — new ticket purchases are closed.';
    return 'Ticket sales are officially open via Nagad only.';
  }, [configLoaded, configExists, config, beforeStart, campaignEnded]);

  return (
    <section
      id="lucky-draw"
      aria-labelledby="lucky-draw-heading"
      className="relative mx-auto mt-20 w-full max-w-[1360px] scroll-mt-10 border border-[#4c161b]/75 bg-[#090405]/92 px-5 py-10 shadow-[0_24px_70px_rgba(0,0,0,0.88)] sm:px-8 sm:py-12 lg:px-10"
    >
      {/* Top Crimson Hairline Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#c81e28] to-transparent"
      />

      {/* Header */}
      <div className="mx-auto max-w-3xl text-center">
        <p className="font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.26em] text-[#e04850]">
          Official Annual Event
        </p>
        <h2
          id="lucky-draw-heading"
          className="blood-title mt-2 font-[family-name:var(--font-display)] text-2xl font-black uppercase tracking-[0.14em] sm:text-4xl"
        >
          THE UNKNOWN – LUCKY MOBILE DRAW
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-[#c9beb8] sm:text-lg">
          One transparent draw every year. Tickets cost{' '}
          <strong className="font-semibold text-[#f5ece8]">10 BDT</strong> each, manually verified via{' '}
          <strong className="font-semibold text-[#f5ece8]">Nagad only</strong>.
        </p>
      </div>

      {/* Prize Showcase Grid */}
      <div className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Apple iPhone 17 Card */}
        <article
          className={`group relative overflow-hidden border bg-[#0e0708]/95 transition-colors ${
            config.winnerAnnounced && config.prizeOption === 'iphone_17'
              ? 'border-[#b91c25] shadow-[0_0_32px_rgba(185,28,37,0.28)]'
              : 'border-[#331417]'
          }`}
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#050304]">
            <img
              src={iphone17Img}
              alt="Apple iPhone 17 Prize Smartphone"
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0506] via-transparent to-transparent" />
            <div
              className={`absolute left-4 top-4 border px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold uppercase tracking-[0.16em] ${
                config.winnerAnnounced && config.prizeOption === 'iphone_17'
                  ? 'border-[#4ade80] bg-[#0b2a17]/95 text-[#bbf7d0]'
                  : 'border-[#7a242c] bg-[#1a0507]/92 text-[#f0d8d5]'
              }`}
            >
              {config.winnerAnnounced
                ? config.prizeOption === 'iphone_17'
                  ? 'Winning Prize Selected'
                  : 'Eligible Prize Pool'
                : '50% Random Chance'}
            </div>
          </div>
          <div className="flex items-end justify-between gap-4 p-5">
            <div>
              <h3 className="font-[family-name:var(--font-display)] text-xl font-bold tracking-[0.08em] text-[#f4ebe7]">
                Apple iPhone 17
              </h3>
              <p className="mt-1 text-sm text-[#b9aea8]">
                Automatically eligible with equal 50/50 selection chance.
              </p>
            </div>
            <span className="font-[family-name:var(--font-display)] text-sm font-semibold uppercase tracking-[0.1em] text-[#e8d2d0] tabular-nums whitespace-nowrap">
              {TICKET_PRICE_BDT} BDT / Ticket
            </span>
          </div>
        </article>

        {/* OnePlus Android Phone Card */}
        <article
          className={`group relative overflow-hidden border bg-[#0e0708]/95 transition-colors ${
            config.winnerAnnounced && config.prizeOption === 'oneplus'
              ? 'border-[#b91c25] shadow-[0_0_32px_rgba(185,28,37,0.28)]'
              : 'border-[#331417]'
          }`}
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#050304]">
            <img
              src={oneplusImg}
              alt="OnePlus Android Phone Prize"
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0506] via-transparent to-transparent" />
            <div
              className={`absolute left-4 top-4 border px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold uppercase tracking-[0.16em] ${
                config.winnerAnnounced && config.prizeOption === 'oneplus'
                  ? 'border-[#4ade80] bg-[#0b2a17]/95 text-[#bbf7d0]'
                  : 'border-[#7a242c] bg-[#1a0507]/92 text-[#f0d8d5]'
              }`}
            >
              {config.winnerAnnounced
                ? config.prizeOption === 'oneplus'
                  ? 'Winning Prize Selected'
                  : 'Eligible Prize Pool'
                : '50% Random Chance'}
            </div>
          </div>
          <div className="flex items-end justify-between gap-4 p-5">
            <div>
              <h3 className="font-[family-name:var(--font-display)] text-xl font-bold tracking-[0.08em] text-[#f4ebe7]">
                OnePlus Android Phone
              </h3>
              <p className="mt-1 text-sm text-[#b9aea8]">
                Automatically eligible with equal 50/50 selection chance.
              </p>
            </div>
            <span className="font-[family-name:var(--font-display)] text-sm font-semibold uppercase tracking-[0.1em] text-[#e8d2d0] tabular-nums whitespace-nowrap">
              {TICKET_PRICE_BDT} BDT / Ticket
            </span>
          </div>
        </article>
      </div>

      {/* Live Metrics + Random Prize Strip */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Ticket className="mx-auto h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.16em] text-[#afa39e]">
            Total Approved Tickets
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black text-[#f6eeea] tabular-nums">
            {config.approvedTicketsCount.toLocaleString()}
          </p>
        </div>

        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Users className="mx-auto h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.16em] text-[#afa39e]">
            Total Participants
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black text-[#f6eeea] tabular-nums">
            {config.participantsCount.toLocaleString()}
          </p>
        </div>

        <div className="border border-[#38161a] bg-[#0e0607]/90 p-5 text-center">
          <Trophy className="mx-auto h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <p className="mt-2 font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.16em] text-[#afa39e]">
            {config.winnerAnnounced ? 'Selected Prize' : 'Ticket Price & Prize'}
          </p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-[#f6eeea]">
            {config.winnerAnnounced
              ? config.prizeLabel || PRIZE_LABELS[config.prizeOption]
              : `${TICKET_PRICE_BDT} BDT · 1 Random Phone`}
          </p>
        </div>
      </div>

      {/* Live 1-Year Countdown Synchronized to Server Time */}
      <div className="mt-6 border border-[#4c191f] bg-[#0d0506]/95 p-6 text-center">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs uppercase tracking-[0.16em] text-[#b9ada7]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#e04850]" aria-hidden="true" />
            Start: {formatDateDisplay(config.startAtMs)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#e04850]" aria-hidden="true" />
            Final Draw: {formatDateDisplay(config.endAtMs)}
          </span>
        </div>

        <p className="mt-3 font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.2em] text-[#d9c8c2]">
          {config.winnerAnnounced
            ? 'Campaign Draw Completed'
            : beforeStart
              ? 'Countdown Until Official Start'
              : campaignEnded
                ? 'Campaign Window Closed — Awaiting Official Draw'
                : 'Time Remaining Until Final Draw'}
        </p>

        <div className="mx-auto mt-4 grid max-w-2xl grid-cols-4 gap-3 sm:gap-5">
          {[
            { label: 'Days', value: String(countdown.days) },
            { label: 'Hours', value: pad2(countdown.hours) },
            { label: 'Minutes', value: pad2(countdown.minutes) },
            { label: 'Seconds', value: pad2(countdown.seconds) },
          ].map((unit) => (
            <div
              key={unit.label}
              className="border border-[#3f161b] bg-[#140709] px-2 py-3 sm:py-4"
            >
              <span className="block font-[family-name:var(--font-display)] text-2xl font-black text-[#ff5862] tabular-nums sm:text-4xl">
                {unit.value}
              </span>
              <span className="mt-1 block text-[11px] uppercase tracking-[0.16em] text-[#b8aca7]">
                {unit.label}
              </span>
            </div>
          ))}
        </div>

        {/* Legal Hold / Sales Status Notice */}
        <div className="mx-auto mt-6 flex max-w-2xl items-center justify-center gap-2.5 border border-[#44191e] bg-[#120708] px-4 py-3 text-sm text-[#e4d7d2]">
          {salesOpenNow ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ade80]" aria-hidden="true" />
          ) : (
            <Lock className="h-4 w-4 shrink-0 text-[#e04850]" aria-hidden="true" />
          )}
          <span>{configError || salesStatusText}</span>
        </div>

        {/* Primary Buy Ticket Action */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={handleOpenBuyModal}
            disabled={!salesOpenNow}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2.5 border px-8 py-3 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.18em] transition-colors ${
              salesOpenNow
                ? 'cursor-pointer border-[#e01b24] bg-[#7f1119] text-white hover:bg-[#a61621]'
                : 'cursor-not-allowed border-[#3d1f23] bg-[#170c0e] text-[#8f827e]'
            }`}
          >
            <Ticket className="h-4 w-4" aria-hidden="true" />
            <span>{salesOpenNow ? 'Buy Ticket (10 BDT)' : 'Ticket Sales Paused'}</span>
          </button>
        </div>
      </div>

      {/* My Ticket & Payment Verification Status Lookup */}
      <div className="mt-8 border border-[#3a171b] bg-[#0c0506]/95 p-5 sm:p-7">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.12em] text-[#f2e8e4]">
              Check Payment &amp; My Tickets
            </h3>
            <p className="mt-1 text-sm text-[#b9ada7]">
              Enter your payment reference code to check verification status, view issued ticket numbers, or submit delivery details after approval.
            </p>
          </div>
          <span className="text-xs uppercase tracking-[0.14em] text-[#9e918c]">
            Nagad Only: {NAGAD_NUMBER}
          </span>
        </div>

        {savedRefs.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-[0.12em] text-[#a69a95]">Saved Refs:</span>
            {savedRefs.map((ref) => (
              <button
                key={ref}
                type="button"
                onClick={() => void handleLookupRef(ref)}
                className={`border px-2.5 py-1 font-mono text-xs transition-colors cursor-pointer ${
                  activeRequest?.refCode === ref
                    ? 'border-[#e01b24] bg-[#2a0c10] text-white'
                    : 'border-[#3a1a1d] bg-[#13080a] text-[#d6c9c4] hover:border-[#8a1a22]'
                }`}
              >
                {ref}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookupRef(lookupInput);
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="e.g. UNK-ABCD1234EFGH"
            aria-label="Payment reference code"
            className="min-h-[44px] flex-1 border border-[#441d21] bg-[#060304] px-4 text-sm text-[#f4ece8] placeholder:text-[#7a6e6a] focus:border-[#c81e28] focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#731820] bg-[#1c090c] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-[#f2e8e4] transition-colors hover:border-[#e01b24] hover:bg-[#2a0d11] cursor-pointer disabled:opacity-60"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{lookupLoading ? 'Checking...' : 'Check Status'}</span>
          </button>
        </form>

        {lookupError && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-[#ff6c75]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{lookupError}</span>
          </p>
        )}

        {activeRequest && (
          <div className="mt-5 border border-[#4a1a20] bg-[#120709] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#341418] pb-4">
              <div>
                <p className="text-xs uppercase tracking-[0.14em] text-[#a79b96]">Reference Code</p>
                <p className="mt-0.5 font-mono text-base font-bold text-[#f7f0ec]">
                  {activeRequest.refCode}
                </p>
                <p className="mt-1 text-sm text-[#c4b8b2]">
                  {activeRequest.ticketQty} Ticket{activeRequest.ticketQty > 1 ? 's' : ''} ·{' '}
                  {activeRequest.amountBdt} BDT
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs uppercase tracking-[0.14em] text-[#a79b96]">Status</p>
                <p
                  className={`mt-1 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.14em] ${
                    activeRequest.status === 'approved'
                      ? 'text-[#4ade80]'
                      : activeRequest.status === 'rejected'
                        ? 'text-[#ff5d67]'
                        : 'text-[#fbbf24]'
                  }`}
                >
                  {activeRequest.status === 'approved'
                    ? 'Approved'
                    : activeRequest.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Verification'}
                </p>
              </div>
            </div>

            {activeRequest.status === 'pending' && (
              <p className="mt-4 text-sm text-[#d4c8c3]">
                Your Nagad payment request is awaiting manual administrator verification. Unique ticket numbers will be generated and displayed here immediately after approval.
              </p>
            )}

            {activeRequest.status === 'rejected' && (
              <p className="mt-4 text-sm text-[#ff878e]">
                Reason: {activeRequest.rejectionReason || 'Payment could not be verified.'}
              </p>
            )}

            {activeRequest.status === 'approved' && (
              <div className="mt-5 space-y-5">
                <div>
                  <p className="font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-[#4ade80]">
                    Your Official Approved Ticket Numbers
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {activeRequest.ticketNumbers.map((ticketNo) => (
                      <div
                        key={ticketNo}
                        className="flex items-center justify-between gap-3 border border-[#2d5a3e] bg-[#07150d] px-3.5 py-2.5"
                      >
                        <span className="font-mono text-sm font-bold text-[#bbf7d0]">
                          {ticketNo}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(ticketNo, `ticket-${ticketNo}`)}
                          className="inline-flex items-center gap-1 text-xs uppercase tracking-[0.1em] text-[#86efac] hover:text-white cursor-pointer"
                        >
                          {copiedKey === `ticket-${ticketNo}` ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Post-Approval Customer Information Form */}
                {activeRequest.customerSubmitted || customerSuccess ? (
                  <div className="flex items-center gap-2.5 border border-[#2a4f38] bg-[#08130c] p-4 text-sm text-[#bbf7d0]">
                    <ShieldCheck className="h-5 w-5 shrink-0 text-[#4ade80]" aria-hidden="true" />
                    <span>
                      Your customer &amp; delivery details have been securely saved for the administrator only. They are never shown publicly.
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitCustomerInfo}
                    className="border border-[#471c21] bg-[#0a0405] p-5"
                  >
                    <h4 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.14em] text-[#f5ece8]">
                      Submit Your Prize Delivery Details
                    </h4>
                    <p className="mt-1 text-xs text-[#b5a9a4]">
                      Collected only after approval and visible strictly to the authorized administrator for prize delivery.
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cust-fullname"
                          className="block text-xs uppercase tracking-[0.12em] text-[#c7bbb6]"
                        >
                          Full Name
                        </label>
                        <input
                          id="cust-fullname"
                          type="text"
                          required
                          minLength={2}
                          maxLength={100}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Enter your full name"
                          className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#050203] px-3.5 text-sm text-[#f4ece8] focus:border-[#c81e28] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cust-mobile"
                          className="block text-xs uppercase tracking-[0.12em] text-[#c7bbb6]"
                        >
                          Mobile Number
                        </label>
                        <input
                          id="cust-mobile"
                          type="tel"
                          required
                          minLength={7}
                          maxLength={20}
                          value={mobileNumber}
                          onChange={(e) => setMobileNumber(e.target.value)}
                          placeholder="e.g. 01XXXXXXXXX"
                          className="mt-1.5 min-h-[42px] w-full border border-[#441d21] bg-[#050203] px-3.5 text-sm text-[#f4ece8] focus:border-[#c81e28] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-4">
                      <label
                        htmlFor="cust-address"
                        className="block text-xs uppercase tracking-[0.12em] text-[#c7bbb6]"
                      >
                        Full Delivery Address
                      </label>
                      <textarea
                        id="cust-address"
                        required
                        minLength={8}
                        maxLength={400}
                        rows={3}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="House/Road, Area, District, Postal Code"
                        className="mt-1.5 w-full border border-[#441d21] bg-[#050203] p-3 text-sm text-[#f4ece8] focus:border-[#c81e28] focus:outline-none"
                      />
                    </div>

                    {customerError && (
                      <p role="alert" className="mt-3 text-sm text-[#ff6c75]">
                        {customerError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={customerSubmitting}
                      className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#e01b24] bg-[#7f1119] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-white transition-colors hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
                    >
                      <span>{customerSubmitting ? 'Saving...' : 'Submit Details Securely'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lucky Winner & Public Transparency Results */}
      <div className="mt-8 border border-[#4a181e] bg-[#0c0506]/95 p-5 sm:p-7">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.14em] text-[#f4ebe7]">
            Lucky Winner &amp; Public Draw Results
          </h3>
        </div>

        {config.winnerAnnounced ? (
          <div className="mt-5 grid grid-cols-1 items-center gap-6 border border-[#b91c25] bg-[#160709] p-6 md:grid-cols-[240px_1fr]">
            <div className="overflow-hidden border border-[#5c1e24] bg-[#060304]">
              <img
                src={config.prizeOption === 'oneplus' ? oneplusImg : iphone17Img}
                alt={config.prizeLabel || PRIZE_LABELS[config.prizeOption]}
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover object-center"
              />
            </div>
            <div className="text-center md:text-left">
              <p className="font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.22em] text-[#4ade80]">
                Automatically Selected Winning Prize — {config.prizeLabel || PRIZE_LABELS[config.prizeOption]}
              </p>
              <p className="mt-2 font-mono text-2xl font-black tracking-[0.12em] text-white sm:text-3xl">
                {config.winningTicketNumber}
              </p>
              <p className="mt-2 text-lg text-[#f0e5e0]">
                Winner: <strong className="font-semibold text-white">{config.winnerDisplayName}</strong>
              </p>
              {config.drawnAtMs > 0 && (
                <p className="mt-1.5 text-xs uppercase tracking-[0.14em] text-[#b3a6a1]">
                  Official Draw Date &amp; Time: {formatDateTimeDisplay(config.drawnAtMs)}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm leading-relaxed text-[#c4b8b2]">
            No winner has been announced yet. Once the official one-year campaign ends, our backend server automatically selects{' '}
            <strong className="text-[#f4ebe7]">one eligible winning ticket</strong> and{' '}
            <strong className="text-[#f4ebe7]">one smartphone prize</strong> (equal 50/50 random chance between Apple iPhone 17 and OnePlus Android Phone) using cryptographically strong randomness. Administrators cannot choose or alter the winning ticket or prize.
          </p>
        )}

        {/* Verifiable Draw History */}
        <div className="mt-6">
          <h4 className="font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.18em] text-[#afa39e]">
            Official Draw History
          </h4>
          {historyLoading ? (
            <p className="mt-2 text-xs text-[#9b8e89]">Loading verified draw log...</p>
          ) : drawHistory.length === 0 ? (
            <p className="mt-2 text-sm text-[#9e918c]">No completed draws recorded yet.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {drawHistory.map((item) => (
                <div
                  key={item.drawId}
                  className="border border-[#38161a] bg-[#080304] p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-[family-name:var(--font-display)] font-bold text-[#f4ebe7]">
                      {item.prizeLabel} — Winner: {item.winnerDisplayName}
                    </span>
                    <span className="text-xs text-[#a89b96]">
                      {formatDateTimeDisplay(item.drawnAtMs)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#c7bbb6]">
                    <span>
                      Winning Ticket: <strong className="font-mono text-[#ff878e]">{item.winningTicketNumber}</strong>
                    </span>
                    <span>Approved Tickets: {item.totalApprovedTickets}</span>
                    <span>Participants: {item.totalParticipants}</span>
                  </div>
                  <p className="mt-2 truncate font-mono text-[11px] text-[#8d807c]" title={item.randomSeedHash}>
                    SHA-256 Proof: {item.randomSeedHash}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Official Rules & Legal Compliance Accordion */}
      <div className="mt-6 border border-[#341619] bg-[#0b0506]/90">
        <button
          type="button"
          onClick={() => setRulesOpen((prev) => !prev)}
          aria-expanded={rulesOpen}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.14em] text-[#e8dcd7]">
            <FileText className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
            <span>Official Rules, Eligibility &amp; Legal Compliance</span>
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#b8aca7] transition-transform ${rulesOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {rulesOpen && (
          <div className="space-y-3 border-t border-[#2d1316] px-5 py-5 text-sm leading-relaxed text-[#c6bab4]">
            <p>
              <strong className="text-[#f2e8e4]">Legal Authorization Notice:</strong> Ticket sales remain paused by default until all required local legal permissions, terms, and payment verification procedures are confirmed by the organizer.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Eligibility:</strong> Participants must be legally eligible under applicable local laws to enter promotional mobile draws and must provide accurate name, mobile number, and full delivery address after ticket approval for prize handover.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Prize Details:</strong> Each campaign awards exactly <strong>ONE smartphone prize</strong> to <strong>ONE winning ticket holder</strong>. When the official one-year period ends, the server automatically and randomly chooses between an <strong>Apple iPhone 17</strong> and a <strong>OnePlus Android Phone</strong> with an equal 50/50 chance. No administrator can manually select or modify the prize.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Payment &amp; Verification:</strong> Ticket price is 10 BDT per ticket. Only <strong>Nagad ({NAGAD_NUMBER})</strong> is accepted. Every submission is manually verified by the organizer before unique random ticket numbers are issued. Duplicate or invalid Transaction IDs are automatically blocked and rejected.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Winner Selection:</strong> After the campaign end date, both the winning ticket and the winning smartphone prize are chosen using cryptographically strong, unbiased server-side randomness (<code className="font-mono text-xs">crypto.randomInt</code>). The winning ticket number, winner name, selected prize, timestamp, and SHA-256 verification hash are stored permanently and cannot be altered.
            </p>
            <p>
              <strong className="text-[#f2e8e4]">Refund Policy:</strong> Rejected requests caused by incorrect/unverified Transaction IDs do not receive tickets. If a campaign is legally required to cancel prior to the draw, approved ticket holders will be contacted via their registered mobile number for a full refund.
            </p>
          </div>
        )}
      </div>

      {/* Buy Ticket Modal (Nagad ONLY) */}
      {buyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="buy-ticket-title"
          className="fixed inset-0 z-[2147480000] flex items-center justify-center overflow-y-auto bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="relative my-auto w-full max-w-lg border border-[#731820] bg-[#0e0607] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.95)] sm:p-7">
            <button
              type="button"
              onClick={() => setBuyModalOpen(false)}
              aria-label="Close ticket purchase modal"
              className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center border border-[#3f1a1f] text-[#c7bbb6] hover:border-[#e01b24] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <h3
              id="buy-ticket-title"
              className="pr-10 font-[family-name:var(--font-display)] text-xl font-bold uppercase tracking-[0.12em] text-[#f5ece8]"
            >
              Buy Lucky Draw Tickets
            </h3>
            <p className="mt-1 text-sm text-[#b9ada7]">
              Payment Method: <strong className="text-[#ff878e]">Nagad ONLY</strong> ({TICKET_PRICE_BDT} BDT per ticket)
            </p>

            {submittedReceipt ? (
              <div className="mt-5 space-y-4">
                <div className="border border-[#2d5a3e] bg-[#07150d] p-4">
                  <div className="flex items-center gap-2 text-[#4ade80]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em]">
                      Payment Request Submitted
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[#d4efe0]">
                    Save your reference code below to track verification status and receive your unique ticket numbers once approved by the administrator.
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-3 border border-[#2d5a3e] bg-[#040c07] px-3.5 py-2.5">
                    <span className="font-mono text-base font-bold text-white">
                      {submittedReceipt.refCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(submittedReceipt.refCode, 'receipt-ref')}
                      className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.1em] text-[#86efac] hover:text-white cursor-pointer"
                    >
                      {copiedKey === 'receipt-ref' ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy Ref</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-[#a5d6b7]">
                    Quantity: {submittedReceipt.ticketQty} ticket{submittedReceipt.ticketQty > 1 ? 's' : ''} · Total: {submittedReceipt.amountBdt} BDT · Status: Pending Verification
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setBuyModalOpen(false)}
                  className="min-h-[44px] w-full border border-[#731820] bg-[#1c090c] font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-white hover:bg-[#2c0e12] cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitPayment} className="mt-5 space-y-5">
                {/* Step 1: Quantity */}
                <div>
                  <label
                    htmlFor="ticket-qty"
                    className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#d6c9c4]"
                  >
                    1. Select Ticket Quantity (1 – {MAX_TICKETS_PER_ORDER})
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[1, 2, 5, 10, 20].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTicketQty(preset)}
                        className={`min-h-[36px] border px-3.5 text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                          ticketQty === preset
                            ? 'border-[#e01b24] bg-[#5a0d13] text-white'
                            : 'border-[#3d1b1f] bg-[#14080a] text-[#cfc2bd] hover:border-[#8f1d26]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <input
                      id="ticket-qty"
                      type="number"
                      min={1}
                      max={MAX_TICKETS_PER_ORDER}
                      value={ticketQty}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10);
                        if (!Number.isNaN(parsed)) {
                          setTicketQty(Math.min(MAX_TICKETS_PER_ORDER, Math.max(1, parsed)));
                        }
                      }}
                      className="min-h-[42px] w-28 border border-[#4a1e23] bg-[#060304] px-3 text-base font-bold text-white tabular-nums focus:border-[#c81e28] focus:outline-none"
                    />
                    <div className="text-right">
                      <span className="block text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                        Total Payment Amount
                      </span>
                      <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[#ff5d67] tabular-nums">
                        {totalAmountBdt} BDT
                      </span>
                    </div>
                  </div>
                </div>

                {/* Step 2: Copy Official Nagad Number */}
                <div className="border border-[#521c22] bg-[#16080a] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e0c8c4]">
                    2. Send {totalAmountBdt} BDT via Nagad ONLY
                  </p>
                  <div className="mt-2.5 flex items-center justify-between gap-3 border border-[#731820] bg-[#090405] px-4 py-3">
                    <span className="font-mono text-lg font-black tracking-[0.08em] text-white">
                      {NAGAD_NUMBER}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(NAGAD_NUMBER, 'nagad-num')}
                      className="inline-flex min-h-[34px] items-center gap-1.5 border border-[#731820] bg-[#2a0c10] px-3 text-xs font-semibold uppercase tracking-[0.1em] text-[#ffccd0] hover:border-[#e01b24] hover:text-white cursor-pointer"
                    >
                      {copiedKey === 'nagad-num' ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-[#b5a9a4]">
                    Open your Nagad app, send exactly <strong>{totalAmountBdt} BDT</strong> to{' '}
                    <strong>{NAGAD_NUMBER}</strong>, then copy the Transaction ID from your SMS/receipt.
                  </p>
                </div>

                {/* Step 3: Paste Nagad Transaction ID */}
                <div>
                  <label
                    htmlFor="nagad-txn-id"
                    className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#d6c9c4]"
                  >
                    3. Paste Nagad Transaction ID
                  </label>
                  <input
                    id="nagad-txn-id"
                    type="text"
                    required
                    minLength={6}
                    maxLength={24}
                    value={nagadTxnId}
                    onChange={(e) => setNagadTxnId(e.target.value)}
                    placeholder="e.g. 74AB92CD"
                    className="mt-2 min-h-[44px] w-full border border-[#4a1e23] bg-[#060304] px-4 font-mono text-sm uppercase tracking-[0.06em] text-white placeholder:font-sans placeholder:normal-case placeholder:text-[#786b67] focus:border-[#c81e28] focus:outline-none"
                  />
                </div>

                {paymentError && (
                  <p role="alert" className="flex items-start gap-2 text-sm text-[#ff6c75]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{paymentError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingPayment || !salesOpenNow}
                  className="min-h-[48px] w-full border border-[#e01b24] bg-[#7f1119] font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.18em] text-white transition-colors hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
                >
                  {submittingPayment ? 'Submitting Request...' : 'Submit Payment Request'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
