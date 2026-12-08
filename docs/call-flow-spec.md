# Call flow spec

## Config (single module) – the ONLY written reference for default values
Rules and other docs use these names only. Real values live in `config/call.ts` / `Config.sol`.

| Name | Default | Meaning |
|---|---|---|
| RING_TIMEOUT_MS | 30000 | Max ring window, server timer, starts at call creation |
| DELIVERY_ACK_MS | 3000 | Wait for call:delivered before treating callee as inactive |
| PRESENCE_TTL_MS | 20000 | Heartbeat freshness for "active" |
| HEARTBEAT_MS | 10000 | Client heartbeat interval |
| LOCK_TIMEOUT_MS | 10000 | Max time to confirm escrow after answer (includes callee-side on-chain verification) |
| TICK_MS | 3000 | Voucher interval |
| VOUCHER_GRACE_MS | 8000 | Callee reports end if no valid voucher |
| ACK_GRACE_MS | 8000 | Caller stops signing and reports end if callee stops acking vouchers |
| IDLE_PROMPT_MS | 60000 | Silence from both sides before the optional "Still there?" prompt |
| IDLE_END_MS | 30000 | Extra wait after the prompt before ending the call |
| DEFAULT_RATE_PER_SECOND | 1 (set by you) | Base units/second applied when a profile has no rate ($0.00006/min). Shown, never silent |
| MIN_RATE_PER_SECOND | 1 | Smallest unit of USDC per second ($0.00006/min); lowest rate a user may enter |
| MAX_RATE_PER_SECOND | set in config | Typo guard: highest rate a user may enter |
| ROOM_UNPAID_CONTINUE_MS | 3600000 (proposed) | How long a room may keep going free after payments stop (host left or budget out) |
| CONFERENCE_MAX_DURATION_MS | 5400000 (set by you: 90 min) | Hard cap on a conference room's total lifetime, counted from room start, including any unpaid time |
| CONFERENCE_END_WARNING_MS | 300000 (proposed) | Warn everyone this long before the cap |
| SETTLE_MAX_UNSETTLED_TICKS | 1 (proposed) | Gateway rail: max ticks a callee/attendee may hold unsubmitted. 1 = submit every tick |
| CONFERENCE_MAX_PARTICIPANTS | 4 (proposed) | Max participants including host in a mesh room |
| JOIN_MIN_COVER_SECONDS | 120 (proposed) | Remaining budget must cover this many seconds across all active legs to admit an attendee |
| ROOM_PER_ATTENDEE_CAP | set per room (proposed default: budget / (CONFERENCE_MAX_PARTICIPANTS - 1)) | Max any single leg can cost |
| CHALLENGE_WINDOW | 15 min | Delay between requestReclaim and finalizeReclaim |
| LOW_BALANCE_SECONDS | 60 | Remaining-cover threshold that triggers the top-up prompt |
| VOICE_NOTE_EXPIRY | 7 days | Voice-note escrow lifetime and ciphertext retention |
| FREE_SECONDS_COOLDOWN_H | 24 | Free-seconds offer usable once per caller per callee per this window |
| FREE_SECONDS_GRANTS_PER_CALLEE_PER_DAY | 20 (proposed) | Total free-seconds grants a callee gives per 24h across all callers |

## Sequence
1. Caller taps Call. Client checks mic permission and read-only balance >= minimum deposit.
2. Client sends `call:invite {callId, to}`. Server creates call, starts RING_TIMEOUT_MS.
3. Server checks the callee relationship.
   - Callee has blocked the caller: run the unreachable-callee path with no push and no delivery. The caller sees "Calling", then `no_answer` at RING_TIMEOUT_MS. Nothing distinguishes it.
   - Otherwise look up callee presence.
     - Active socket: send invite, wait DELIVERY_ACK_MS for `call:delivered`.
       - Ack received -> state `ringing`, caller sees "Ringing".
       - No ack -> state `calling`, send push, caller sees "Calling".
     - No active socket: state `calling`, send push.
4. If callee client later connects and acks within the window -> `ringing`.
5. Callee Accept -> state `connecting`. Caller opens escrow with this callId (session key registered). Server watches the chain event and matches it by callId, caller and callee. The callee client reads the escrow from its own RPC and verifies it (callee, callId, open, deposit, expiresAt, voucherSigner taken from chain).
   - Confirmed by server and verified by callee within LOCK_TIMEOUT_MS -> `call:active`, enable audio, start voucher ticks.
   - Not confirmed or verification fails -> end `failed_lock`, no charge.
6. Callee Decline -> end `declined`. Caller Cancel -> end `cancelled`. Timer fires -> end `no_answer`.
7. Active: caller sends voucher every TICK_MS over data channel. Callee verifies and acks each one. No valid voucher for VOUCHER_GRACE_MS -> callee client REPORTS `call:end(missed_vouchers)`. No ack for ACK_GRACE_MS -> caller client REPORTS `call:end(network)`. The server validates the report against the state and applies the transition.
8. Hangup (either side): the latest voucher is settled (callee submits, or the relayer path submits a callee-signed `SettleAuth`). Both sides show summary.

## Transition table
| From | Event | Source | To |
|---|---|---|---|
| calling | callee ack | callee client | ringing |
| calling/ringing | answer | callee client | connecting |
| calling/ringing | decline | callee client | ended(declined) |
| calling/ringing | cancel | caller client | ended(cancelled) |
| calling/ringing | timer | server timer | ended(no_answer) |
| calling/ringing | callee busy | server | ended(busy) |
| connecting | escrow confirmed + callee verified | chain watcher + callee client | active |
| connecting | lock timeout / tx fail / verification fail | server timer / chain watcher / callee client | ended(failed_lock) |
| active | hangup | either client | ended(completed) |
| active | no valid voucher for VOUCHER_GRACE_MS | callee client report | ended(missed_vouchers) |
| active | no ack for ACK_GRACE_MS | caller client report | ended(network) |
| active | connection lost > grace | server (ICE/DTLS state report + heartbeat) | ended(network) |
All other (state, event, source) combinations are rejected and logged. A client can never report a reason that is not valid for the current state (for example, a report of `missed_vouchers` while the call is only ringing).

## Edge cases
- Answer arrives after timeout: reject, tell callee "Call ended".
- Cancel and answer race: first processed by server wins.
- Same callee has another active call: `busy`.
- Callee has two devices: first answer wins, others get `answered_elsewhere`.
- Duplicate or replayed messages for a callId: ignore if already applied.
- Blocked caller: indistinguishable from an unreachable callee, same timeline and copy.
- Server restart: active calls are recovered from persisted state; ringing calls past their deadline end as no_answer.

Nomino ID generation constant (config): NOMINO_ID_RANDOM_CHARS = 11 (proposed), plus 1 check character. See docs/identity-spec.md.