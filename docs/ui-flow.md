# UI flow (app and website)

## Caller
1. Profile / dial screen (app) or creator page `/@handle` or `/id/<ID>` (website). The dial pad takes a Nomino ID or a handle; a mistyped ID fails locally on the check character before any network call. Shows rate per minute and a Call button. No live availability shown.
2. Pre-call checks: sign in (Privy), mic permission, balance >= minimum deposit. If balance low: "Add funds to call".
3. Call screen states:
   | State | Label | Notes |
   |---|---|---|
   | calling | "Calling…" | callee device not confirmed; push sent |
   | ringing | "Ringing…" | callee device confirmed |
   | connecting | "Connecting securely…" | escrow opening and being verified, no audio yet |
   | active | timer + running cost | balance left, low-balance warning, End button |
   | ended | summary | duration, total USDC, refund, tx link when settled, Report / Block |
   Cancel button is available in calling/ringing. Show a subtle ring progress indicator for RING_TIMEOUT_MS.
4. End states: "No answer" (retry / call back later), "Declined", "Busy", "Couldn't connect, you were not charged". There is NO separate "unavailable" state: a blocked caller sees "Calling…" then "No answer", exactly like an unreachable callee.

## Callee
- Incoming screen: caller handle, rate, Accept / Decline.
- Website/PWA banner while signed in: "Keep Nomino open to receive calls."
- Missed call list with call-back button.
- After call: earnings summary and settlement status (pending / settled), Report / Block.

## Onboarding (first run)
1. Welcome: one screen, what Nomino is (pay-per-second voice calls between wallets). No "phone line" wording.
2. Sign in with Privy (email / social / wallet). A Privy App ID is required in `.env`.
3. Your Nomino ID is generated for you and shown with Copy and QR. Optionally pick a handle (vanity alias) and a display name (validated and escaped).
4. Explain the microphone permission BEFORE the browser prompt; request it only from a user tap.
5. Funding: show testnet USDC balance and the add-funds action (one balance, not two rows).
6. iOS only: "Add to Home Screen" guide before offering notifications.
Skippable where possible; never block the dial screen behind steps 5-6.

## Navigation and motion
- Bottom tabs (proposed, adjust to taste): Dial, Recents, Contacts, Earnings, Profile.
- Motion: animated transitions on onboarding steps and on tab switching. Keep them short and purposeful.
- Respect `prefers-reduced-motion`: replace movement with a plain fade or no animation.
- Never animate or delay call state labels, the running-cost counter or the End button. No tab transitions that cover an active-call banner.
- A persistent mini bar shows the active call (timer, cost, End) on every tab.

## Profile page (own profile, planned for later)
Stub only until scheduled. When built: handle, display name, wallet address, rate, freeSeconds, voice-note price, published encryption key, contacts and blocks management. Pure settings, no live availability.

## Website specifics
- Creator paid-link page `/@handle`: handle, rate, Call button. Logged-out visitors sign in first.
- Desktop browsers can call; receiving on a closed tab is not supported in v1.
- Never show a creator's real-time online status to unauthenticated visitors.

## Copy rules
- Show amounts below $0.01 with up to 6 decimals (e.g. $0.0054). Never round a non-zero amount to $0.00.
- Never say "phone line" or "always reachable" until the native wrapper with VoIP push ships.
- Never promise latency numbers or privacy beyond what 50-security-privacy.mdc allows.
- Never claim "first". See docs/market-notes.md for the safe claim.

## Added screens and states
- Contact calls show "Free" instead of a rate. Strangers see the rate before dialing.
- Free-seconds offer: "First 30 seconds free" label on the callee profile; running cost stays at 0 until the free time ends. When the offer is refused, show the normal rate before dialing.
- Low balance: banner with a one-tap "Add funds" that calls topUp.
- No answer: "Leave a voice note" button with the price shown. After sending, show "Voice note sent. Refunded if not opened within the expiry window."
- Receipts: after every paid call the caller and callee each get a receipt (duration, amount, refund, settlement link from config). Private by default, shareable only by the owner.
- Earnings (callee): totals by day/week, per-call list, pending vs settled, CSV export.
- Contacts: only people the CALLEE has added get free calls. A friend request alone grants nothing.
- Report / Block: on the call summary and on voice notes. Shows a short confirmation only, never what happens to the other side.

## Conference screens (draft, docs/conference-spec.md)
App (mobile, build first, simplified):
- Host create: attendees (max 3), time chip 15 / 30 / 60 / 90 min, computed total in USDC, Start. No budget field.
- Attendee invite: host, other invited handles, the rate they will be paid (labelled "Default rate" if it is the default), and "Everyone in the room can see handles." Accept / Decline.
- In room: list of people with state dot and speaking indicator; top bar with running cost and time left; Mute, Leave. Host: "+15 min" chip.
- Host Leave sheet: "Leave (room stays open)" / "End for everyone".
- Unpaid banner for everyone left: "Host left. Payments stopped. You can keep talking free, or leave."
- "Budget too low" and "Budget used up, payments stopped" states are explicit, never silent.
- Summary: one receipt line per leg tagged "Conference"; the host also sees the room total.
Web / desktop (later): everything above plus custom budget, per-attendee cap, live per-attendee cost, host mute/remove, CSV, continueAfterHost toggle.
Motion rules from this doc apply: never animate or delay state labels, running cost, or End/Leave.

## Rate in onboarding and profile
- Onboarding step after the handle: "Your rate: $0.00006/min (default)". Keep or change. Never silently applied.
- Profiles and invites label the default as "Default rate".
