import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  ensureAdminInitializedInBackend,
  googleProvider,
} from '../lib/firebase';
import {
  fetchAdminSwitchInfo,
  notifyAdminAutoHide,
  sendAdminControlEmail,
  setAdminSwitchStatus,
  type AdminSwitchInfo,
} from '../lib/adminSwitchClient';
import {
  approvePaymentRequest,
  executeOfficialDraw,
  fetchAdminDashboardData,
  PRIZE_LABELS,
  rejectPaymentRequest,
  syncServerTimeOffset,
  updateCampaignSettings,
  type AdminDashboardData,
  type PaymentRequest,
  type PaymentStatus,
  type PrizeOption,
} from '../services/lotteryService';

interface AdminDashboardModalProps {
  onClose: () => void;
}

type AdminTab = 'settings' | 'requests' | 'customers' | 'draw';
type StatusFilter = 'all' | PaymentStatus;

function toDateTimeLocalValue(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTime(ms: number): string {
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

export function AdminDashboardModal({ onClose }: AdminDashboardModalProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('requests');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  // Filters & search
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [requestSearch, setRequestSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');

  // Inline confirm states (no window.confirm/alert)
  const [confirmApproveRef, setConfirmApproveRef] = useState<string | null>(null);
  const [rejectingRef, setRejectingRef] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmDrawOpen, setConfirmDrawOpen] = useState(false);

  // Settings form state
  const [prizeOption, setPrizeOption] = useState<PrizeOption>('iphone_17');
  const [legalVerified, setLegalVerified] = useState(false);
  const [salesEnabled, setSalesEnabled] = useState(false);
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Email-controlled Admin Sign-In visibility switch state
  const [switchInfo, setSwitchInfo] = useState<AdminSwitchInfo | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const isAuthorized = Boolean(
    user &&
      user.emailVerified === true &&
      user.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase(),
  );

  useEffect(() => {
    void syncServerTimeOffset().then(setServerOffsetMs);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (nextUser) {
        const validAdmin =
          nextUser.emailVerified === true &&
          nextUser.email?.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase();
        if (!validAdmin) {
          await signOut(auth);
          setUser(null);
          setAuthError('Access Denied. This dashboard is restricted to the authorized administrator account only.');
          setAuthReady(true);
          return;
        }
        await Promise.all([
          ensureAdminInitializedInBackend(),
          notifyAdminAutoHide(),
        ]);
      }
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingData(true);
    setActionError('');
    try {
      const [next, nextSwitch] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminSwitchInfo().catch(() => null),
      ]);
      setData(next);
      if (nextSwitch) setSwitchInfo(nextSwitch);
      setPrizeOption(next.config.prizeOption);
      setLegalVerified(next.config.legalVerified);
      setSalesEnabled(next.config.salesEnabled);
      setStartInput(toDateTimeLocalValue(next.config.startAtMs));
      setEndInput(toDateTimeLocalValue(next.config.endAtMs));
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to load admin dashboard data.',
      );
    } finally {
      setLoadingData(false);
    }
  }, [isAuthorized]);

  useEffect(() => {
    if (isAuthorized) {
      void loadDashboard();
    }
  }, [isAuthorized, loadDashboard]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const signedIn = result.user;
      if (
        !signedIn.emailVerified ||
        signedIn.email?.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()
      ) {
        await signOut(auth);
        setAuthError(
          'Access Denied. Only the authorized administrator Gmail account may access this dashboard.',
        );
        return;
      }
      await Promise.all([
        ensureAdminInitializedInBackend(),
        notifyAdminAutoHide(),
      ]);
      const refreshed = await fetchAdminSwitchInfo().catch(() => null);
      if (refreshed) setSwitchInfo(refreshed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in was cancelled.');
      } else {
        setAuthError('Unable to sign in with Google. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setData(null);
    setSwitchInfo(null);
    setActionSuccess('');
    setActionError('');
  };

  const handleToggleSwitch = async (nextEnabled: boolean) => {
    setActionError('');
    setActionSuccess('');
    setSwitchBusy(true);
    try {
      const updated = await setAdminSwitchStatus(nextEnabled);
      setSwitchInfo((prev) =>
        prev
          ? { ...prev, enabled: updated.enabled, updatedAt: updated.updatedAt }
          : {
              enabled: updated.enabled,
              updatedAt: updated.updatedAt,
              emailConfigured: false,
              emailProvider: 'Resend',
            },
      );
      setActionSuccess(
        nextEnabled
          ? 'Public Admin Sign-In button turned ON live for all visitors.'
          : 'Public Admin Sign-In button turned OFF and hidden from all visitors.',
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to update Admin Sign-In switch.',
      );
    } finally {
      setSwitchBusy(false);
    }
  };

  const handleSendControlEmail = async () => {
    setActionError('');
    setActionSuccess('');
    setSendingEmail(true);
    try {
      const res = await sendAdminControlEmail();
      setActionSuccess(
        `Private TURN ON / TURN OFF control links sent to ${AUTHORIZED_ADMIN_EMAIL} (expires in ${res.expiresInMinutes ?? 30} minutes, single-use).`,
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not send control email.',
      );
    } finally {
      setSendingEmail(false);
    }
  };

  const liveCounts = useMemo(() => {
    const requests = data?.requests ?? [];
    const pending = requests.filter((r) => r.status === 'pending').length;
    const approved = requests.filter((r) => r.status === 'approved').length;
    const rejected = requests.filter((r) => r.status === 'rejected').length;
    const totalBdtFromRequests = requests
      .filter((r) => r.status === 'approved')
      .reduce((acc, r) => acc + r.amountBdt, 0);
    return {
      pending,
      approved,
      rejected,
      totalCollectedBdt: Math.max(data?.stats.totalCollectedBdt ?? 0, totalBdtFromRequests),
    };
  }, [data]);

  const filteredRequests = useMemo(() => {
    const q = requestSearch.trim().toLowerCase();
    return (data?.requests ?? []).filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        req.refCode.toLowerCase().includes(q) ||
        req.nagadTxnId.toLowerCase().includes(q) ||
        req.ticketNumbers.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [data, statusFilter, requestSearch]);

  const filteredCustomerRows = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const approvedReqs = (data?.requests ?? []).filter((r) => r.status === 'approved');
    return approvedReqs
      .map((req) => ({
        req,
        customer: data?.customers[req.refCode] ?? null,
      }))
      .filter(({ req, customer }) => {
        if (!q) return true;
        return (
          req.refCode.toLowerCase().includes(q) ||
          req.ticketNumbers.some((t) => t.toLowerCase().includes(q)) ||
          (customer?.fullName.toLowerCase().includes(q) ?? false) ||
          (customer?.mobileNumber.toLowerCase().includes(q) ?? false)
        );
      });
  }, [data, customerSearch]);

  const handleSaveSettings = async () => {
    if (!data) return;
    setActionError('');
    setActionSuccess('');
    setSavingSettings(true);
    try {
      const startAtMs = Date.parse(startInput);
      const endAtMs = Date.parse(endInput);
      if (Number.isNaN(startAtMs) || Number.isNaN(endAtMs)) {
        throw new Error('Please choose valid start and final draw dates.');
      }
      await updateCampaignSettings({
        prizeOption,
        legalVerified,
        salesEnabled,
        startAtMs,
        endAtMs,
        winnerAlreadyAnnounced: data.config.winnerAnnounced,
      });
      setActionSuccess('Campaign settings updated successfully.');
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not update campaign settings.',
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApprove = async (req: PaymentRequest) => {
    if (!data) return;
    setActionError('');
    setActionSuccess('');
    setBusyId(req.refCode);
    try {
      const existingSet = new Set(data.tickets.map((t) => t.ticketNumber));
      const issued = await approvePaymentRequest(
        req,
        existingSet,
        liveCounts.pending,
        data.stats,
      );
      setConfirmApproveRef(null);
      setActionSuccess(
        `Approved ${req.refCode} and issued ${issued.length} unique ticket${issued.length > 1 ? 's' : ''}.`,
      );
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to approve payment request.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: PaymentRequest) => {
    if (!data) return;
    setActionError('');
    setActionSuccess('');
    setBusyId(req.refCode);
    try {
      await rejectPaymentRequest(req, rejectReason, liveCounts.pending, data.stats);
      setRejectingRef(null);
      setRejectReason('');
      setActionSuccess(`Rejected payment request ${req.refCode}.`);
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to reject payment request.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRunDraw = async () => {
    if (!data) return;
    setActionError('');
    setActionSuccess('');
    setBusyId('draw');
    try {
      const serverNow = Date.now() + serverOffsetMs;
      const record = await executeOfficialDraw(data.config, serverNow);
      setConfirmDrawOpen(false);
      setActionSuccess(
        `Official winner selected: ${record.winningTicketNumber} (${record.winnerDisplayName}). Record permanently locked.`,
      );
      await loadDashboard();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to execute official draw.');
    } finally {
      setBusyId(null);
    }
  };

  const serverNowMs = Date.now() + serverOffsetMs;
  const canExecuteDraw = Boolean(
    data &&
      !data.config.winnerAnnounced &&
      data.config.approvedTicketsCount > 0 &&
      serverNowMs >= data.config.endAtMs,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Private Administrator Dashboard"
      className="fixed inset-0 z-[2147482000] flex flex-col overflow-y-auto bg-[#040203]/97 p-4 text-[#ece2dd] sm:p-6"
    >
      <div className="mx-auto w-full max-w-6xl border border-[#5f1920] bg-[#0b0506] shadow-[0_24px_80px_rgba(0,0,0,0.95)]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#3a161a] px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-[#e04850]" aria-hidden="true" />
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold uppercase tracking-[0.14em] text-white">
                Admin Dashboard — Lucky Draw
              </h2>
              <p className="text-xs text-[#a89b96]">
                {isAuthorized
                  ? `Authorized account: ${AUTHORIZED_ADMIN_EMAIL}`
                  : 'Authorized administrator access only'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isAuthorized && (
              <>
                <button
                  type="button"
                  onClick={() => void loadDashboard()}
                  disabled={loadingData}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#441c21] bg-[#14080a] px-3 text-xs uppercase tracking-[0.12em] text-[#d6c9c4] hover:border-[#c81e28] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#441c21] bg-[#14080a] px-3 text-xs uppercase tracking-[0.12em] text-[#d6c9c4] hover:border-[#c81e28] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Dashboard"
              className="inline-flex h-9 w-9 items-center justify-center border border-[#4a1c21] text-[#d4c8c3] hover:border-[#e01b24] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!authReady ? (
          <div className="p-12 text-center text-sm text-[#b9ada7]">Verifying session...</div>
        ) : !isAuthorized ? (
          <div className="mx-auto max-w-md px-6 py-14 text-center">
            <Lock className="mx-auto h-9 w-9 text-[#e04850]" aria-hidden="true" />
            <h3 className="mt-4 font-[family-name:var(--font-display)] text-xl font-bold uppercase tracking-[0.12em] text-white">
              Restricted Administrator Area
            </h3>
            <p className="mt-2 text-sm text-[#bfb3ae]">
              Sign in with the authorized Google account to manage Nagad payment verifications, campaign settings, customer delivery records, and the official winner draw.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 border border-[#8a1e27] bg-[#21090c] p-3.5 text-left text-sm text-[#ff878e]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-[#e01b24] bg-[#7f1119] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.18em] text-white hover:bg-[#a61621] cursor-pointer disabled:opacity-60"
            >
              <span>{signingIn ? 'Signing In...' : 'Sign In With Google'}</span>
            </button>
          </div>
        ) : (
          <div className="p-5 sm:p-7">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Ticket className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Approved Tickets
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-white tabular-nums">
                  {data?.config.approvedTicketsCount ?? 0}
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Wallet className="h-4 w-4 text-[#4ade80]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Total Collected
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#bbf7d0] tabular-nums">
                  {liveCounts.totalCollectedBdt.toLocaleString()} BDT
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Users className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Pending Requests
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#fde68a] tabular-nums">
                  {liveCounts.pending}
                </p>
              </div>
              <div className="border border-[#3d181c] bg-[#120709] p-4">
                <Trophy className="h-4 w-4 text-[#e04850]" aria-hidden="true" />
                <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-[#a79a95]">
                  Sales Status
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-white">
                  {data?.config.winnerAnnounced
                    ? 'Drawn'
                    : data?.config.salesEnabled && data?.config.legalVerified
                      ? 'Open'
                      : 'Paused'}
                </p>
              </div>
            </div>

            {actionError && (
              <div role="alert" className="mt-4 flex items-start gap-2 border border-[#8a1e27] bg-[#21090c] p-3.5 text-sm text-[#ff878e]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}
            {actionSuccess && (
              <div role="status" className="mt-4 flex items-start gap-2 border border-[#2d5a3e] bg-[#08150d] p-3.5 text-sm text-[#bbf7d0]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionSuccess}</span>
              </div>
            )}

            {/* Tab Bar */}
            <div className="mt-6 flex flex-wrap gap-2 border-b border-[#3a161a] pb-3">
              {[
                { id: 'requests' as const, label: `Payment Requests (${data?.requests.length ?? 0})` },
                { id: 'customers' as const, label: `Tickets & Customers (${liveCounts.approved})` },
                { id: 'settings' as const, label: 'Campaign Settings' },
                { id: 'draw' as const, label: 'Official Draw & History' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] border px-4 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'border-[#e01b24] bg-[#5a0e14] text-white'
                      : 'border-[#3b191d] bg-[#13080a] text-[#cfc2bd] hover:border-[#8f1d26]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="mt-5">
              {/* PAYMENT REQUESTS TAB */}
              {activeTab === 'requests' && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                      {(['pending', 'approved', 'rejected', 'all'] as StatusFilter[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setStatusFilter(s)}
                          className={`border px-3 py-1.5 text-xs uppercase tracking-[0.12em] cursor-pointer ${
                            statusFilter === s
                              ? 'border-[#c81e28] bg-[#2a0c10] text-white'
                              : 'border-[#38181c] bg-[#110708] text-[#b9ada7]'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={requestSearch}
                      onChange={(e) => setRequestSearch(e.target.value)}
                      placeholder="Search Ref Code, Txn ID, Ticket..."
                      className="min-h-[38px] w-full border border-[#441d21] bg-[#060304] px-3 text-xs text-white focus:border-[#c81e28] focus:outline-none sm:w-64"
                    />
                  </div>

                  {filteredRequests.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#9e918c]">
                      No payment requests match this filter.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredRequests.map((req) => (
                        <div
                          key={req.refCode}
                          className="border border-[#3d191e] bg-[#100607] p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="font-mono text-sm font-bold text-white">
                                  {req.refCode}
                                </span>
                                <span
                                  className={`text-[11px] font-bold uppercase tracking-[0.14em] ${
                                    req.status === 'approved'
                                      ? 'text-[#4ade80]'
                                      : req.status === 'rejected'
                                        ? 'text-[#ff6c75]'
                                        : 'text-[#fbbf24]'
                                  }`}
                                >
                                  {req.status}
                                </span>
                              </div>
                              <p className="text-xs text-[#cfc2bd]">
                                Nagad Txn ID:{' '}
                                <strong className="font-mono text-white">{req.nagadTxnId}</strong> ·{' '}
                                Qty: <strong>{req.ticketQty}</strong> · Amount:{' '}
                                <strong className="text-[#ff878e]">{req.amountBdt} BDT</strong>
                              </p>
                              <p className="text-[11px] text-[#9b8e89]">
                                Submitted:{' '}
                                {req.submittedAt
                                  ? formatDateTime(req.submittedAt.toMillis())
                                  : 'Just now'}
                              </p>
                              {req.ticketNumbers.length > 0 && (
                                <p className="text-[11px] text-[#86efac]">
                                  Tickets: {req.ticketNumbers.join(', ')}
                                </p>
                              )}
                              {req.rejectionReason && (
                                <p className="text-[11px] text-[#ff878e]">
                                  Rejection Reason: {req.rejectionReason}
                                </p>
                              )}
                            </div>

                            {req.status === 'pending' && (
                              <div className="flex flex-col items-end gap-2">
                                {confirmApproveRef === req.refCode ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-[#bbf7d0]">
                                      Issue {req.ticketQty} ticket{req.ticketQty > 1 ? 's' : ''}?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyId === req.refCode}
                                      onClick={() => void handleApprove(req)}
                                      className="border border-[#4ade80] bg-[#14532d] px-3 py-1.5 text-xs font-bold uppercase text-white cursor-pointer disabled:opacity-50"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmApproveRef(null)}
                                      className="border border-[#441d21] px-2.5 py-1.5 text-xs text-[#cfc2bd] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : rejectingRef === req.refCode ? (
                                  <div className="flex flex-col items-end gap-2">
                                    <input
                                      type="text"
                                      value={rejectReason}
                                      onChange={(e) => setRejectReason(e.target.value)}
                                      placeholder="Reason (optional)"
                                      className="min-h-[34px] w-56 border border-[#5f1d24] bg-[#060304] px-2.5 text-xs text-white focus:outline-none"
                                    />
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={busyId === req.refCode}
                                        onClick={() => void handleReject(req)}
                                        className="border border-[#e01b24] bg-[#7f1119] px-3 py-1.5 text-xs font-bold uppercase text-white cursor-pointer disabled:opacity-50"
                                      >
                                        Confirm Reject
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRejectingRef(null);
                                          setRejectReason('');
                                        }}
                                        className="border border-[#441d21] px-2.5 py-1.5 text-xs text-[#cfc2bd] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingRef(null);
                                        setConfirmApproveRef(req.refCode);
                                      }}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#2d7a4a] bg-[#0c2e19] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#bbf7d0] hover:bg-[#14532d] cursor-pointer"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>APPROVE</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmApproveRef(null);
                                        setRejectingRef(req.refCode);
                                      }}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#8a1e27] bg-[#2a0b0f] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#ff9da3] hover:bg-[#471117] cursor-pointer"
                                    >
                                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>REJECT</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CUSTOMERS & TICKETS TAB */}
              {activeTab === 'customers' && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[#b5a9a4]">
                      Private customer PII (visible strictly to authorized Admin only).
                    </p>
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search name, phone, ref, ticket..."
                      className="min-h-[38px] w-full border border-[#441d21] bg-[#060304] px-3 text-xs text-white focus:border-[#c81e28] focus:outline-none sm:w-64"
                    />
                  </div>

                  {filteredCustomerRows.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#9e918c]">
                      No approved customer records yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredCustomerRows.map(({ req, customer }) => (
                        <div
                          key={req.refCode}
                          className="border border-[#3d191e] bg-[#100607] p-4 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d1316] pb-2">
                            <span className="font-mono text-xs font-bold text-white">
                              {req.refCode} · {req.amountBdt} BDT ({req.ticketQty} ticket{req.ticketQty > 1 ? 's' : ''})
                            </span>
                            <span className="font-mono text-xs text-[#86efac]">
                              {req.ticketNumbers.join(', ')}
                            </span>
                          </div>
                          {customer ? (
                            <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#d6c9c4] sm:grid-cols-3">
                              <div>
                                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#9b8e89]">
                                  Full Name
                                </span>
                                <strong className="text-white">{customer.fullName}</strong>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#9b8e89]">
                                  Mobile Number
                                </span>
                                <strong className="font-mono text-white">
                                  {customer.mobileNumber}
                                </strong>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase tracking-[0.12em] text-[#9b8e89]">
                                  Delivery Address
                                </span>
                                <span className="text-[#f2e8e4]">{customer.deliveryAddress}</span>
                              </div>
                            </div>
                          ) : (
                            <p className="mt-2.5 text-xs text-[#fbbf24]">
                              Customer has not submitted delivery details yet.
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CAMPAIGN SETTINGS TAB */}
              {activeTab === 'settings' && data && (
                <div className="max-w-2xl space-y-5">
                  {/* Email-Controlled Admin Sign-In Visibility Switch */}
                  <div className="space-y-3 border border-[#5a1c22] bg-[#120709] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-[family-name:var(--font-display)] text-sm font-bold uppercase tracking-[0.12em] text-white">
                          Public Admin Sign-In Button Switch
                        </h3>
                        <p className="mt-0.5 text-xs text-[#b5a9a4]">
                          Automatically turns OFF whenever you complete Google Admin login.
                        </p>
                      </div>
                      <span
                        className={`border px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${
                          switchInfo?.enabled
                            ? 'border-[#4ade80] bg-[#0b2a17] text-[#bbf7d0]'
                            : 'border-[#731820] bg-[#21090c] text-[#ff9da3]'
                        }`}
                      >
                        {switchInfo === null ? 'Syncing' : switchInfo.enabled ? 'Visible' : 'Hidden'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={switchBusy || switchInfo?.enabled === true}
                        onClick={() => void handleToggleSwitch(true)}
                        className="min-h-[36px] border border-[#2d7a4a] bg-[#0c2e19] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#bbf7d0] hover:bg-[#14532d] cursor-pointer disabled:opacity-45"
                      >
                        Turn ON
                      </button>
                      <button
                        type="button"
                        disabled={switchBusy || switchInfo?.enabled === false}
                        onClick={() => void handleToggleSwitch(false)}
                        className="min-h-[36px] border border-[#8a1e27] bg-[#2a0b0f] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#ff9da3] hover:bg-[#471117] cursor-pointer disabled:opacity-45"
                      >
                        Turn OFF
                      </button>
                      <button
                        type="button"
                        disabled={sendingEmail}
                        onClick={() => void handleSendControlEmail()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#5f2228] bg-[#1a0a0d] px-4 text-xs font-semibold uppercase tracking-[0.1em] text-[#f0e3de] hover:border-[#e01b24] cursor-pointer disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5 text-[#e04850]" aria-hidden="true" />
                        <span>{sendingEmail ? 'Sending...' : 'Send Control Email'}</span>
                      </button>
                    </div>

                    {switchInfo && !switchInfo.emailConfigured && (
                      <p className="text-xs text-[#fbbf24]">
                        Email delivery is not yet configured. Add valid <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> secrets on the server to send private TURN ON / TURN OFF email links.
                      </p>
                    )}
                  </div>

                  {data.config.winnerAnnounced && (
                    <div className="border border-[#8a1e27] bg-[#21090c] p-4 text-sm text-[#ff9da3]">
                      The official winner has already been announced. Prize, dates, and winning draw records are permanently locked.
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="admin-prize-select"
                      className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#d6c9c4]"
                    >
                      Announced Campaign Prize
                    </label>
                    <select
                      id="admin-prize-select"
                      disabled={data.config.winnerAnnounced}
                      value={prizeOption}
                      onChange={(e) => setPrizeOption(e.target.value as PrizeOption)}
                      className="mt-2 min-h-[42px] w-full border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none disabled:opacity-60"
                    >
                      <option value="iphone_17">{PRIZE_LABELS.iphone_17}</option>
                      <option value="oneplus">{PRIZE_LABELS.oneplus}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-start-date"
                        className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#d6c9c4]"
                      >
                        Lottery Start Date
                      </label>
                      <input
                        id="admin-start-date"
                        type="datetime-local"
                        disabled={data.config.winnerAnnounced}
                        value={startInput}
                        onChange={(e) => setStartInput(e.target.value)}
                        className="mt-2 min-h-[42px] w-full border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-end-date"
                        className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#d6c9c4]"
                      >
                        Final Draw Date
                      </label>
                      <input
                        id="admin-end-date"
                        type="datetime-local"
                        disabled={data.config.winnerAnnounced}
                        value={endInput}
                        onChange={(e) => setEndInput(e.target.value)}
                        className="mt-2 min-h-[42px] w-full border border-[#4a1e23] bg-[#060304] px-3 text-sm text-white focus:border-[#c81e28] focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 border border-[#4a1e23] bg-[#130709] p-4">
                    <label className="flex items-start gap-3 text-sm text-[#e6dbd6] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={data.config.winnerAnnounced}
                        checked={legalVerified}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setLegalVerified(checked);
                          if (!checked) setSalesEnabled(false);
                        }}
                        className="mt-1 h-4 w-4 accent-[#e01b24]"
                      />
                      <span>
                        <strong>Legal Verification Complete:</strong> I confirm all required local legal authorizations, terms, and Nagad payment arrangements have been verified.
                      </span>
                    </label>

                    <label className="flex items-start gap-3 text-sm text-[#e6dbd6] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={data.config.winnerAnnounced || !legalVerified}
                        checked={salesEnabled}
                        onChange={(e) => setSalesEnabled(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#e01b24]"
                      />
                      <span>
                        <strong>Enable Public Ticket Sales</strong> (Requires legal verification above).
                      </span>
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={savingSettings || data.config.winnerAnnounced}
                    onClick={() => void handleSaveSettings()}
                    className="min-h-[44px] border border-[#e01b24] bg-[#7f1119] px-7 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-white hover:bg-[#a61621] cursor-pointer disabled:opacity-50"
                  >
                    {savingSettings ? 'Saving...' : 'Save Campaign Settings'}
                  </button>
                </div>
              )}

              {/* OFFICIAL DRAW & HISTORY TAB */}
              {activeTab === 'draw' && data && (
                <div className="space-y-6">
                  <div className="border border-[#521a20] bg-[#130709] p-5">
                    <h3 className="font-[family-name:var(--font-display)] text-base font-bold uppercase tracking-[0.14em] text-white">
                      Run Official Random Winner Draw
                    </h3>
                    <p className="mt-1.5 text-sm text-[#c4b8b2]">
                      Eligible Approved Tickets: <strong className="text-white">{data.config.approvedTicketsCount}</strong> · Final Draw Date:{' '}
                      <strong className="text-white">{formatDateTime(data.config.endAtMs)}</strong>
                    </p>

                    {data.config.winnerAnnounced ? (
                      <div className="mt-4 border border-[#2d5a3e] bg-[#07150d] p-4 text-sm text-[#bbf7d0]">
                        Official draw completed and permanently locked. Winning Ticket:{' '}
                        <strong className="font-mono text-white">
                          {data.config.winningTicketNumber}
                        </strong>{' '}
                        — Winner: <strong className="text-white">{data.config.winnerDisplayName}</strong>.
                      </div>
                    ) : !canExecuteDraw ? (
                      <p className="mt-3 text-xs text-[#fbbf24]">
                        The draw button unlocks automatically after the Final Draw Date passes and at least 1 approved ticket exists.
                      </p>
                    ) : confirmDrawOpen ? (
                      <div className="mt-4 flex flex-wrap items-center gap-3 border border-[#8a1e27] bg-[#21090c] p-4">
                        <span className="text-sm text-[#ffccd0]">
                          This action selects one winner permanently using cryptographic randomness and cannot be undone. Proceed?
                        </span>
                        <button
                          type="button"
                          disabled={busyId === 'draw'}
                          onClick={() => void handleRunDraw()}
                          className="border border-[#e01b24] bg-[#8f111a] px-4 py-2 text-xs font-bold uppercase text-white cursor-pointer disabled:opacity-50"
                        >
                          {busyId === 'draw' ? 'Drawing...' : 'Confirm Official Draw'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDrawOpen(false)}
                          className="border border-[#4a1e23] px-3 py-2 text-xs text-[#d6c9c4] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDrawOpen(true)}
                        className="mt-4 inline-flex min-h-[44px] items-center gap-2 border border-[#e01b24] bg-[#7f1119] px-6 font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-white hover:bg-[#a61621] cursor-pointer"
                      >
                        <Trophy className="h-4 w-4" aria-hidden="true" />
                        <span>Execute Official Draw</span>
                      </button>
                    )}
                  </div>

                  <div>
                    <h4 className="font-[family-name:var(--font-display)] text-xs font-bold uppercase tracking-[0.16em] text-[#afa39e]">
                      Immutable Draw History ({data.drawHistory.length})
                    </h4>
                    {data.drawHistory.length === 0 ? (
                      <p className="mt-2 text-sm text-[#9e918c]">No draws recorded yet.</p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {data.drawHistory.map((item) => (
                          <div key={item.drawId} className="border border-[#38161a] bg-[#090405] p-4 text-xs">
                            <div className="flex flex-wrap justify-between gap-2">
                              <strong className="text-sm text-white">
                                {item.prizeLabel} — {item.winnerDisplayName} ({item.winningTicketNumber})
                              </strong>
                              <span className="text-[#a89b96]">{formatDateTime(item.drawnAtMs)}</span>
                            </div>
                            <p className="mt-1.5 text-[#c7bbb6]">
                              Draw ID: <span className="font-mono">{item.drawId}</span> · Tickets: {item.totalApprovedTickets} · Participants: {item.totalParticipants}
                            </p>
                            <p className="mt-1 break-all font-mono text-[11px] text-[#8d807c]">
                              SHA-256 Proof: {item.randomSeedHash}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
