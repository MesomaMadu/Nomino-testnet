# Conference calls spec (DRAFT, v4)

Status: draft. Rail: Circle Gateway Nanopayments FIRST (decision 2026-11-24). Everything marked "verify in spike" depends on the Nanopayments spike in docs/payment-rail-decision.md. The custom-escrow version is a fallback sketch at the bottom, not built.

## Model in one line
A conference is ONE media room plus ONE room budget. The host pays each attendee at that attendee's own published rate. Attendees pay nothing and sign nothing. Joining is a signaling step, not a chain transaction.

## Why this is short
- Old idea: one escrow per attendee = N transactions, N confirmations, N callee-side verifications.
- Draft: the host sets a room budget once. Each attendee is a "leg": the same call state machine as a 1:1 call (docs/call-flow-spec.md), with its own callId, ring timer and rate. A leg never needs its own escrow.

## Roles and billing
- Host: creates the room, sets the budget, invites attendees, pays.
- Attendee: accepts an invite, is paid per second by the host at their own rate (`ratePerSecond` from their profile, frozen at join).
- Not supported: attendees paying each other, attendees paying the host, per-room custom rates (later).

## Duration cap
- A room lives at most CONFERENCE_MAX_DURATION_MS (90 minutes for now), counted from room start. Unpaid time counts toward it, so ROOM_UNPAID_CONTINUE_MS can never push a room past the cap.
- Everyone gets a warning CONFERENCE_END_WARNING_MS before the cap. At the cap the room ends (`max_duration`) and payments stop.
- The budget never needs to cover more than the cap. The "+15 min" chip stops working once the cap would be exceeded; after that the host must start a new room.
- Escrow fallback only: `expiresAt` must cover CONFERENCE_MAX_DURATION_MS plus a CHALLENGE_WINDOW margin.

## Default rate
- Every profile has a rate. If the user has not set one, DEFAULT_RATE_PER_SECOND applies (set by you: 1 base unit per second = $0.00006/min = $0.0036/hour, the smallest rate the system can express, so there is no rounding).
- It applies everywhere a rate applies: 1:1 calls and conference legs. Voice notes keep their own price.
- A user's own rate always overrides the default. The rate is frozen when a call or leg starts; later changes affect future calls only.
- It is never applied silently: onboarding shows "Your rate: $0.00006/min (default)" and the user taps to keep or change it. Profiles and invites label it "Default rate" when it is the default.
- MIN_RATE_PER_SECOND (1, the smallest unit) and MAX_RATE_PER_SECOND bound what anyone can enter, as a typo guard. Values live in config.
- Conference budgets use each attendee's effective rate (their own or the default).
- At the default rate a tick (TICK_MS = 3 s) is 3 base units, and a full CONFERENCE_MAX_DURATION_MS leg is 5400 units = $0.0054 per attendee. UI must show amounts below $0.01 with up to 6 decimals and never round a non-zero amount to $0.00.

## Platform scope: app first, simplified
One protocol, two UIs. The app is a subset of the web/desktop UI, never a different flow.

### App (mobile, build first)
- Create: pick up to 3 attendees (contacts, recents or a handle), then pick a time chip: 15 / 30 / 60 / 90 min. The app computes the budget (sum of attendee rates x time) and shows the total in USDC. No custom budget field, no cap editing (the per-attendee cap is automatic).
- Invite and join: the normal ring screen. Accept or Decline.
- In the room: a simple list of people with a state dot and a speaking indicator; a top bar with running cost and time left; Mute and Leave.
- Host Leave sheet: "Leave (room stays open)" / "End for everyone". "+15 min" chip raises the budget in the app if the Gateway balance covers it and the room cap allows it.
- Summary: one receipt line per leg, with the room total for the host.
- Not in the app v1: custom budget, per-attendee caps, live per-attendee cost, host mute/remove, CSV, scheduling, more than 4 participants.
- Mobile limits: a PWA in the background may lose the microphone (notably on iOS). Show a "Keep Nomino open" banner (see 40-mobile-incoming-calls.mdc). A native wrapper improves this later.

### Web / desktop (later, full)
Same flows plus: custom budget, per-attendee cap, live per-attendee cost breakdown, host mute/remove, CSV export, the `continueAfterHost` toggle, larger tiles.

## Media vs billing
- Billing is a STAR: host -> each attendee.
- Media is a MESH for up to CONFERENCE_MAX_PARTICIPANTS (host included). Attendee-to-attendee audio is free and unbilled.
- An attendee's audio to anyone is enabled only while their leg is `active`.
- Above the mesh limit an SFU is needed. That breaks peer-to-peer end-to-end media privacy, so it is out of scope for this draft (see "Later").

## Room states
`open` -> `active` -> (`unpaid`) -> `ended(reason)`
- open: host created the room and set the budget; invites can go out.
- active: the host is in the room and at least one leg is being paid.
- unpaid: nobody is paying (host left or dropped, or the budget ran out). Billing is stopped. The people still in the room keep talking for free over the same peer-to-peer connections.
- ended reasons: host_ended (host chose End for everyone), no_attendees, unpaid_timeout (ROOM_UNPAID_CONTINUE_MS reached), max_duration (CONFERENCE_MAX_DURATION_MS reached), network.

## Leg states
A leg reuses the call states: `calling` -> `ringing` -> `connecting` -> `active` -> `ended(reason)`.
- Same server-owned timers, same transition table and sources as 1:1 (10-call-lifecycle.mdc). Reported liveness ends (`call:end` with a reason) still go through server validation.
- `connecting` for a leg means: host's payment path to this attendee is ready (see Payment steps) and the attendee client has verified it. No chain transaction is required to join.
- Invite rules are the 1:1 rules: blocked host gets the unreachable path (host sees "No answer", normal timing). Never reveal a block.
- One active call per user stays true: an attendee in a room (or a call) gets `busy` for other invites.

## Budget
- Host sets `roomBudget` (USDC base units) at creation. All values come from config; there is no float math.
- Join check (server + host client): a leg may start only if remaining budget covers JOIN_MIN_COVER_SECONDS at that attendee's rate across ALL active legs. Otherwise the invite is refused with "Budget too low".
- Each tick the host client computes the total it will pay; it stops signing and ends affected legs `failed_funds` the moment remaining budget cannot cover the next tick. An exhausted budget stops payments and moves the room to `unpaid` (same path as the host leaving). The host can extend the budget to go back to `active`.
- Host UI shows: running total, per-attendee cost, remaining budget and time left at the current spend, with a hard stop at the budget.
- Per-attendee cap (ROOM_PER_ATTENDEE_CAP) limits what any single leg can cost, so one expensive attendee cannot drain the budget.

## Payment steps (rail-agnostic, rail supplies each)
The conference code talks to the `PaymentRail` interface only:
1. `fundRoom(budget)` – host funds the room budget.
2. `payTick(attendeeId, amount)` – host pays one attendee for one tick.
3. `stopPaying(attendeeId)` – leg ends, no more ticks.
4. `settleOrRefund()` – attendees collect what they are owed; host recovers what is left.

### Gateway version (default)
- Funding: host's Gateway balance must cover `roomBudget` at room creation (read-only check). If the host tops up, that is one onchain deposit before the room starts. Nothing happens on-chain when attendees join or leave.
- Tick: every TICK_MS the host client signs one authorization per active attendee (amount = attendee rate * tick length, whole seconds, integer base units) and sends it over that attendee's data channel.
- Settle: the ATTENDEE client is the seller. It submits each authorization to Gateway `settle` (the low-latency, funds-locking call, not verify-only) within SETTLE_MAX_UNSETTLED_TICKS ticks (default every tick, see docs/payment-rail-decision.md) and acks the host. The host never calls settle, so N attendees means N independent settle streams, each at the 1:1 rate. Verify in spike: whether the attendee can call settle directly, and whether Gateway rate-limits many settles per second from one buyer.
- Failure: a leg whose settle fails or whose acks stop for ACK_GRACE_MS ends; already-settled ticks stay paid.
- End of room: nothing to refund on-chain; unspent Gateway balance simply stays with the host.
- Blast radius (verify in spike): the host signs from the wallet that holds the Gateway balance. Option A: room budget enforced in the app only. Option B: a short-lived room wallet funded with just the budget, so a leaked key costs at most the budget; unspent is withdrawn at room end. Decide after the spike.

## Host leaves or drops
The host is the payer, not the media server. Voice runs peer to peer between whoever is in the room, so the room does not need the host to keep going. What stops is the money.
- Host drops (network): short reconnect grace, the same as 1:1. If the host is back in time, nothing changes.
- Host chooses Leave: the sheet offers "Leave (room stays open, payments stop)" or "End for everyone". Leave is the default choice.
- Either way (grace expired, or Leave): all legs stop billing, settled ticks stay paid, and the room goes `unpaid`.
- Everyone still in the room sees a clear banner: "Host left. Payments stopped. You can keep talking free, or leave." Attendees were being paid, so each one chooses to stay or leave.
- The room ends when fewer than 2 people are left, when someone with host rights presses End for everyone (host only), or at ROOM_UNPAID_CONTINUE_MS.
- Why the cap: free continuation still costs you TURN relay bandwidth with no revenue. ROOM_UNPAID_CONTINUE_MS bounds that.
- Resuming: if the host rejoins or extends the budget while the room is `unpaid`, the room returns to `active` and payment restarts for attendees still in the room. Verify this transition in design review.
- Host can turn this off (`continueAfterHost` = false, web/desktop settings): then Leave behaves like End for everyone.
- No host promotion in this draft: an attendee cannot take over as payer (later).

## Attendee leaves or drops
- Leg ends; billing for that attendee stops; the rest of the room continues. Room ends `no_attendees` when the last attendee leaves.

## Receipts and earnings
- Each leg produces a normal receipt for host and attendee (one per leg), built from settlement records, never from client-reported amounts.
- Host gets a room summary: total spent, per-attendee breakdown, budget used.
- Attendee earnings dashboard shows conference legs as normal calls with a "Conference" tag.

## Privacy and abuse
- Invite shows the attendee: who the host is (display name + Nomino ID), the other invited people, and the rate they will be paid. Attendees accept explicitly.
- Display names and Nomino IDs in a room are visible to all participants. Say so on the invite screen.
- Report and Block on the room summary apply per participant. No audio retained.
- Rate-limit room creation and invites per host. Cap rooms per host.

## Fallback sketch: multi-payee room escrow (NOT built)
Only if the Gateway spike fails. Needs design review and audit before any code.
- `openRoomEscrow(roomId, maxPayees, perPayeeCap, expiresAt)`: host deposit = maxPayees * perPayeeCap. Immutable, USDC only.
- Joining is still off-chain. Host session key signs cumulative vouchers naming each payee, each <= perPayeeCap.
- `claim(roomId, payee, cumulativeAmount, seq, sig)`: payee claims once; slots first-come up to maxPayees.
- Host reclaim stays two-step with CHALLENGE_WINDOW so late claimers are not shorted. Unclaimed vouchers expire at the end of the window.
- Extra audit surface: multi-payee accounting. Conflicts with "keep it dead simple" in 20-escrow-vouchers.mdc, which is why Gateway goes first.

## Later (not in this draft)
SFU rooms above the mesh limit, a new payer taking over when the host leaves, per-room rates, attendee-paid rooms, recording.
