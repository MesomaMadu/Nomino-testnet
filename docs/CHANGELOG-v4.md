# Changes from v3 to v4 (DRAFT)

## Added
- docs/conference-spec.md: conference calls as one media room plus one room budget. The host pays each attendee at the attendee's own rate. Each attendee is a leg that reuses the 1:1 state machine. Joining is a signaling step with no chain transaction.
- .cursor/rules/80-conference.mdc: the rules for it.
- Budget rules: admission check (JOIN_MIN_COVER_SECONDS), hard stop, per-attendee cap, host UI totals.
- Gateway-first version: host signs one authorization per attendee per tick; the attendee is the seller and calls settle; the host never calls settle.
- Fallback sketch (not built): multi-payee room escrow, only if the spike fails.

## Updated
- docs/payment-rail-decision.md: decision update (Gateway first, 2026-11-24) and conference spike questions 7-10.
- docs/call-flow-spec.md: conference config names (CONFERENCE_MAX_PARTICIPANTS, JOIN_MIN_COVER_SECONDS, ROOM_PER_ATTENDEE_CAP; values proposed).
- 10-call-lifecycle.mdc rule 19, 60-scope-roadmap.mdc, docs/ui-flow.md, docs/test-plan.md, README and AGENTS.

## Still unknown (spike)
Attendee-as-seller settle, concurrent settle limits, batch settle, room-wallet funding time, host signer blast radius.

## Revision 2 (2026-11-24)
- Room no longer ends when the host leaves: new `unpaid` state, billing stops, people keep talking free, capped by ROOM_UNPAID_CONTINUE_MS (relay cost). Budget exhaustion uses the same path. Host Leave vs End for everyone.
- Default rate: DEFAULT_RATE_PER_SECOND (proposed 1000 units/s = $0.06/min), shown and confirmed in onboarding, labelled in UI, bounded by MIN/MAX_RATE_PER_SECOND.
- Platform scope: conferences are built in the mobile app first with a simplified UI (time chips, auto budget and caps, max 4); web/desktop later adds the advanced controls. Same protocol, UI subset only.
- market-notes: conference/paid-group findings and a safe claim.

## Revision 3 (2026-11-24)
- Default rate set to 1 base unit/second ($0.00006/min), the smallest expressible rate. MIN_RATE_PER_SECOND = 1. Small amounts display with up to 6 decimals.
- Conference max duration set to 90 minutes (CONFERENCE_MAX_DURATION_MS), counted from room start including unpaid time; time chips 15/30/60/90; warning before the cap.
- Settlement timing documented: escrow rail collects once after the call; Gateway rail submits each tick (SETTLE_MAX_UNSETTLED_TICKS = 1) because ticks are separate authorizations. Dust note for the escrow fallback. Spike question 11 added (authorization validity window, minimum fees, throttling).
- Verified: Nanopayments supports payments down to $0.000001 and is permissionless.

## Revision 4 (2026-11-24)
- Nomino ID: every account gets a generated, dialable ID (docs/identity-spec.md, rule 05). Three identifiers: internal userId, public Nomino ID, optional handle alias.
- Dialing, contacts, blocks, reports, receipts and rooms updated to use IDs/userIds; the dial pad validates a check character on the client; unknown IDs behave like unreachable callees (no existence oracle).
- Open: alphanumeric (proposed) vs numeric ID.

- market-notes: safe claim no longer says "escrow-protected" (Gateway is the first rail).
