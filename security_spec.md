# Security Specification — THE UNKNOWN Lucky Mobile Draw

## 1. Data Invariants
1. Only the verified Google account `sajimsure@gmail.com` (`email_verified == true`) can hold Admin permissions.
2. Public visitors can never `list` payment requests, customer details, approved tickets, transaction IDs, or admin stats.
3. Payment requests can only be created when `lotteryConfig/current` has `salesEnabled == true`, `legalVerified == true`, `winnerAnnounced == false`, and `request.time` is inside `[startAtMs, endAtMs]`.
4. Every payment request must enforce `amountBdt == ticketQty * 10`, `status == 'pending'`, `ticketNumbers == []`, and atomic creation of `usedTxnIds/{nagadTxnIdNormalized}` preventing duplicate Nagad Transaction IDs.
5. `customerDetails/{refCode}` (fullName, mobileNumber, deliveryAddress) is strictly readable by the Admin only and can only be created once when `paymentRequests/{refCode}.status == 'approved'` and `customerSubmitted == false`.
6. `approvedTickets/{ticketNumber}` and `drawHistory/{drawId}` are strictly immutable (`update` and `delete` denied for everyone, including the Admin).
7. Once `lotteryConfig/current.winnerAnnounced` becomes `true`, the winner fields cannot be secretly modified or erased.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ email: "sajimsure@gmail.com", email_verified: false }` reading `/adminStats/summary` -> `PERMISSION_DENIED`.
2. **Non-Admin Gmail**: `{ email: "attacker@gmail.com", email_verified: true }` approving `/paymentRequests/UNK-12345678` -> `PERMISSION_DENIED`.
3. **Self-Approved Payment**: Public creating `/paymentRequests/UNK-12345678` with `status: "approved"` and `ticketNumbers: ["UNK-99999999"]` -> `PERMISSION_DENIED`.
4. **Tampered Ticket Price**: Public creating `/paymentRequests/UNK-12345678` with `ticketQty: 10, amountBdt: 10` -> `PERMISSION_DENIED`.
5. **Shadow Ghost Field**: Public creating `/paymentRequests/UNK-12345678` with extra field `isAdminApproved: true` -> `PERMISSION_DENIED`.
6. **Duplicate Transaction ID**: Submitting a second payment request reusing an existing `usedTxnIds/{txnId}` or omitting the atomic `usedTxnIds` create -> `PERMISSION_DENIED`.
7. **PII Scraping**: Public attempting `get` or `list` on `/customerDetails/{refCode}` -> `PERMISSION_DENIED`.
8. **Premature Customer Submission**: Submitting `/customerDetails/{refCode}` while payment status is still `pending` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating a document with a 500-char or invalid-character ID -> `PERMISSION_DENIED`.
10. **Sales Closed Bypass**: Creating a payment request while `salesEnabled == false` or `legalVerified == false` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating a payment request with client-forged `submittedAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Secret Winner Alteration**: Even Admin attempting `update` or `delete` on `/drawHistory/{drawId}` or changing `winningTicketNumber` once `winnerAnnounced == true` -> `PERMISSION_DENIED`.
