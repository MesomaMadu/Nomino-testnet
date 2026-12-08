# Test plan (required before merging money-path changes)

## Foundry (contracts)
- Voucher replay on a different escrowId fails.
- Voucher replay on a different chainId / verifyingContract fails.
- cumulativeAmount > deposit fails.
- Wrong signer fails; correct voucherSigner succeeds.
- Non-callee cannot settle; payout always goes to stored callee.
- settle pays callee and refunds caller remainder in one transaction; second settle fails.
- requestReclaim before expiresAt fails.
- finalizeReclaim before CHALLENGE_WINDOW fails.
- Callee can settle after requestReclaim but before finalizeReclaim.
- Reentrancy attempt on settle/settleFor/finalizeReclaim fails.
- Fuzz: random deposits/amounts never let payout + refund exceed deposit.
- `EscrowOpened` carries the callId passed to openEscrow.

## settleFor (relayer path)
- A relayer with a valid voucher but no calleeSig cannot settle.
- A calleeSig for amount A cannot be used to settle amount B, a different seq, or a different escrow.
- A calleeSig after its deadline fails.
- Payout and refund go to the stored callee and caller regardless of who submits.
- A calleeSig cannot be replayed after the escrow is closed.
- The callee can still self-settle if the relayer never submits.

## Signaling / state machine
- Active socket but no call:delivered within DELIVERY_ACK_MS -> shows calling and sends push.
- Late ack within the window -> moves calling to ringing.
- Timer fires at RING_TIMEOUT_MS -> no_answer; late answer rejected.
- Cancel/answer race resolves to exactly one outcome.
- Second invite to a busy callee -> busy.
- Two callee devices: one answers, the other receives answered_elsewhere.
- Escrow not confirmed within LOCK_TIMEOUT_MS -> failed_lock, no charge.
- No chain transaction is made for unanswered, declined, or cancelled calls.
- Client-reported `call:end` is accepted only for a reason valid in the current state (e.g. missed_vouchers while ringing is rejected and logged).
- Server binds the EscrowOpened event to the call by callId; an event with another callId, caller or callee does not move the call to active.
- Blocked caller: no push is sent, nothing is delivered to the callee, the caller sees calling then no_answer at RING_TIMEOUT_MS, and the response timeline matches the unreachable-callee case within a small tolerance.

## Callee-side escrow verification
- Callee client refuses audio when the escrow's callee is not the callee, the callId differs, the deposit is too low, expiresAt is too close, or the escrow is already closed -> failed_lock.
- A voucherSigner supplied in a data-channel or signaling message is ignored; the one on-chain is used.

## Voucher liveness
- Callee drops call when vouchers stop for VOUCHER_GRACE_MS.
- Callee rejects voucher with lower seq or lower amount.
- Callee rejects voucher below rate * elapsed - grace.
- Callee crash then relaunch: stored latest voucher is settled before expiresAt.

## TURN / ops
- Expired TURN credential is rejected.
- Credential for another user's call is not issued.
- Relay to private IP ranges is denied.
- Per-user quota enforced.
- Relay-vs-direct ratio and relayed bytes per call are logged.

## Build / CI
- CI runs a production `vite build`. It fails if `@stripe/stripe-js` is missing from package.json.

## Added tests
- Contract uses the 6-decimal ERC-20 USDC interface only; a test proves no native-18-decimal value is ever mixed into amounts.
- Rate of 1 base unit/sec over a 3-second tick produces exact integer cumulative amounts.
- Per-minute price entry converts to integer units/second and the UI shows the effective rate (e.g. $0.10/min -> 1667 units/s).
- topUp raises deposit, keeps older vouchers valid, cannot shorten expiresAt, cannot be called after reclaim is requested.
- Callee with zero USDC can settle through the relayer path or the chosen sponsored-gas path.
- Caller stops signing and reports the end when voucher acks stop for ACK_GRACE_MS.
- Free seconds: vouchers are zero until freeSeconds elapse; second free-seconds use by the same caller within the cooldown is refused.
- Free seconds: after FREE_SECONDS_GRANTS_PER_CALLEE_PER_DAY grants, further offers are refused; a caller who never funded a wallet or completed a paid call is refused.
- Free-for-contacts call never opens an escrow; a non-contact is charged normally.
- Voice note: escrow refunds the sender after expiry if never settled; callee can settle with the pre-signed voucher before expiry.
- Voice note: the server-side stored object is ciphertext only; the voucher is not readable without the callee's key.
- Report / Block stores only call id, handles, timestamps and the reporter's note; no audio is stored.
- iOS native: a VoIP push for an already-cancelled call is still reported to CallKit and then ended.

## Conference (draft)
- Joining and leaving an attendee makes no chain transaction and creates no escrow.
- Each leg follows the 1:1 transition table; a client report invalid for the leg's state is rejected.
- Admission is refused when remaining budget cannot cover JOIN_MIN_COVER_SECONDS across all active legs, and accepted otherwise.
- Host client stops signing and ends affected legs `failed_funds` when the next tick cannot be covered; already-settled ticks stay paid.
- ROOM_PER_ATTENDEE_CAP stops any one leg from exceeding the cap.
- Attendee-to-attendee audio is enabled only while the attendee's own leg is active.
- Host drop past the grace window moves the room to `unpaid`: billing stops, settled ticks stay paid, remaining people keep audio, everyone sees the banner, and no attendee is charged anything.
- Host chooses Leave: room goes `unpaid`. Host chooses End for everyone: room ends and all audio stops.
- Budget runs out: payments stop and the room goes `unpaid` (not ended while 2+ people remain).
- `unpaid` room ends when fewer than 2 people remain, and at ROOM_UNPAID_CONTINUE_MS.
- Host rejoins or extends the budget during `unpaid`: room returns to `active` and payment restarts for attendees still present (verify in design review).
- With `continueAfterHost` off, Leave behaves like End for everyone.
- Default rate: a profile with no rate gets DEFAULT_RATE_PER_SECOND in 1:1 calls and conference legs; a user's own rate overrides it; the rate is frozen at call/leg start; entries outside MIN/MAX_RATE_PER_SECOND are rejected; the default is shown and labelled, never silent.
- App time chips (15 / 30 / 60 / 90) compute budget = sum of attendee effective rates x time, using integer math, and the displayed total matches.
- App build exposes no UI the protocol cannot express (no app-only states).
- Attendee leave ends only that leg; last attendee leaving ends the room `no_attendees`.
- A host blocked by an invitee sees Calling then No answer on the normal timeline; no push and no delivery.
- One active call per user: an attendee in a room gets `busy` for another invite.
- Per-leg receipts and the room summary are built from settlement records and match; client-reported amounts are ignored.
- Server never sees authorization contents (data channel only).
- Gateway rail (after spike): attendee-as-seller settle succeeds for each tick; N concurrent attendees at TICK_MS show no throttling for 10 minutes (pass criterion to agree before running).

## Default rate, duration cap, settlement timing
- Profile without a rate gets DEFAULT_RATE_PER_SECOND = 1; each 3 s tick is exactly 3 base units; amounts under $0.01 display with up to 6 decimals and never as $0.00.
- MIN_RATE_PER_SECOND = 1 is accepted; 0 and anything above MAX_RATE_PER_SECOND are rejected.
- Conference room ends with `max_duration` at CONFERENCE_MAX_DURATION_MS from room start, unpaid time included; a warning fires at CONFERENCE_END_WARNING_MS; "+15 min" is refused when it would pass the cap.
- ROOM_UNPAID_CONTINUE_MS never extends a room past CONFERENCE_MAX_DURATION_MS.
- Gateway rail: with SETTLE_MAX_UNSETTLED_TICKS = 1 every tick is submitted; unsettled authorizations at hangup are submitted immediately; after an app crash, stored authorizations are submitted on next launch while still valid.
- Escrow rail: no settlement is required during the call; only the latest voucher is collected after hangup.

## Nomino ID (draft)
- Generated IDs use only the 32-character alphabet, are 12 characters long, and pass the check character.
- Input normalisation: lowercase, hyphens, spaces, O -> 0, I and L -> 1 all resolve to the same ID.
- Every single-character substitution of a valid ID fails the check (exhaustive test). Transposition detection coverage is measured and documented.
- A mistyped ID fails on the client with no network request.
- Collision on generation triggers regeneration; the unique index holds under concurrent sign-ups.
- IDs are not sequential and are not derivable from the wallet address, email or Privy ID.
- A deleted account's ID is never reissued.
- A well-formed nonexistent ID, a blocked caller and an offline callee all see Calling then No answer on the same timeline; no endpoint reveals whether an ID exists.
- Changing a handle does not break contacts, blocks, receipts or open rooms.
- Handle validation: length, charset, reserved words, case-insensitive uniqueness.
