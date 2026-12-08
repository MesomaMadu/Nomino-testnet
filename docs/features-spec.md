# Features spec

## 1. Free for contacts
Tables: contacts(owner_id, contact_id, created_at), blocks(owner_id, blocked_id). All ids are internal `userId`s; the UI shows display name + Nomino ID (docs/identity-spec.md).
Invite flow: if callee has caller in contacts -> call.free = true, rate = 0, skip escrow. If callee has blocked caller -> run the unreachable-callee path (no push, no delivery, calling then no_answer at RING_TIMEOUT_MS). Otherwise normal paid flow.
Edge: if the callee removes a contact mid-call, the free call continues; the next call is paid.

## 2. Pay-to-leave voice note
1. Caller sees "No answer" and taps "Leave a voice note" (price shown).
2. Client records up to VOICE_NOTE_MAX_SECONDS and prepares the payload.
3. Client opens escrow (callId = the missed call's id or a fresh id, deposit = price, expiresAt = now + VOICE_NOTE_EXPIRY, up to VOICE_NOTE_MAX_EXPIRY) and signs one voucher for the full price with the session key.
4. Client encrypts audio AND the voucher together to the callee's published encryption key and uploads the ciphertext (size capped). The server never sees the voucher.
5. Server stores the ciphertext, sends a normal push to the callee.
6. Callee opens the note, decrypts, and settles with the voucher (self-submit, or sign a SettleAuth for the relayer). If never settled, sender runs requestReclaim then finalizeReclaim after CHALLENGE_WINDOW.
Failure cases to handle: upload succeeded but escrow failed (delete ciphertext, no charge); escrow succeeded but upload failed (reclaim path); callee never opens (expiry refund).
Report and Block are available on every note.

## 3. Free first seconds
Callee profile: freeSeconds. Both clients compute billableSeconds = max(0, elapsed - freeSeconds). Server stores usage: (caller, callee, last_free_used_at) and a per-callee grants counter. The server refuses the offer inside FREE_SECONDS_COOLDOWN_H, after FREE_SECONDS_GRANTS_PER_CALLEE_PER_DAY grants, and for callers who never funded a wallet or completed a paid call. When refused it tells the caller the rate up front.

## 4. Receipts and earnings
Source of truth: Settled events from the escrow contract (or Gateway settlement records if that rail is chosen). Index them; never trust client-reported amounts.
Receipt fields: call id, handles, duration, billable seconds, amount paid, refund, settlement reference.
Earnings: group by day/week, show pending (voucher held, not yet settled) and settled, export CSV.

## 5. Report and Block
Available on the call summary and on voice notes. Stores call id, handles, timestamps and the reporter's note. No audio retained. Blocking changes how the blocked caller's future calls behave (unreachable-callee path) and is never revealed to them.

## 6. Default rate
Every profile has a rate. No rate set -> DEFAULT_RATE_PER_SECOND (1 base unit/second = $0.00006/min, the smallest expressible rate). Applies to 1:1 calls and conference legs; voice notes keep their own price. The user's own rate always overrides it; it is frozen at call/leg start. Onboarding shows it and asks the user to keep or change it. Entry is bounded by MIN_RATE_PER_SECOND and MAX_RATE_PER_SECOND.
