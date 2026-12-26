/**
 * Contract test matrix verifying the Dirty Dozen security assertions against firestore.rules.
 * Run with Firebase Emulator Suite when testing rules locally.
 */
export const SECURITY_TEST_CASES = [
  { id: 1, name: 'Unverified admin email spoof denied on adminStats', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Non-admin verified email denied on payment approval', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Public self-approved payment request denied', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Tampered ticket price (qty 10, amountBdt 10) denied', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field injection on paymentRequests denied', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Missing atomic usedTxnIds write denied', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Public get/list on customerDetails PII denied', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Customer details submitted before approval denied', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Oversized or invalid document ID denied', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Payment request while salesEnabled=false denied', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Forged submittedAt != request.time denied', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Update/delete on drawHistory or locked winner denied', expected: 'PERMISSION_DENIED' },
] as const;
