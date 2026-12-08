# Identity spec: the Nomino ID (DRAFT v4)

Every account gets a generated Nomino ID. It is the dialable address, like a phone number, so nobody has to share a wallet address or invent a handle to be called.

## Three identifiers
- `userId`: internal UUID. Never shown. Primary key for contacts, blocks, calls, receipts, reports and rooms.
- Nomino ID: public, generated, dialable. Immutable in v1.
- Handle: optional vanity alias. Unique, changeable, resolves to the Nomino ID. Display name: not unique, free text, always escaped.

## Nomino ID format (proposed)
- Alphabet: Crockford base32 (digits and letters without I, L, O, U): 32 characters.
- 11 random characters + 1 check character = 12 characters, displayed in groups of four: `XXXX-XXXX-XXXX`.
- Random characters come from a CSPRNG: 11 x 5 = 55 bits, about 3.6e16 possible IDs. Enumeration is infeasible even before rate limits.
- Check character: weighted sum of the 11 characters mod 32 with ODD weights. Odd weights guarantee every single-character substitution is detected. Document and test transposition coverage; do not claim more.
- Input is normalised before use: case-insensitive, hyphens and spaces ignored, O -> 0, I and L -> 1.
- Never sequential. Never derived from the wallet address, email or Privy ID. Never reused after an account is deleted (tombstone).
- Uniqueness is enforced by a unique index; on collision, generate again.
- Length and alphabet live in config (NOMINO_ID_RANDOM_CHARS).

## Rules
1. Generated server-side on first successful sign-in, after the Privy token is verified. One per account. Rate-limit account creation.
2. On the wire, dialing uses the Nomino ID (`call:invite {to: nominoId}`). The server resolves handle -> Nomino ID -> userId. The client never needs the callee's wallet address to dial.
3. The dial pad accepts a Nomino ID or a handle. Pasted or scanned IDs are normalised and checksum-validated on the client BEFORE any network call, so a typo fails locally and never rings a stranger.
4. Sharing: the profile shows the ID with Copy and QR. Deep link `/id/<ID>` opens the dial screen. Creator pages keep `/@handle` and also resolve `/id/<ID>`.
5. Contacts, blocks, reports, receipts and conference rooms store `userId`. The UI shows display name plus Nomino ID.
6. An ID is public but not secret, and it is NOT authentication. Knowing an ID only lets someone attempt a call.
7. No endpoint reveals whether an ID exists. A well-formed ID that does not exist, a blocked caller, and an offline callee all get the same unreachable-callee experience (Calling, then No answer, normal timing).
8. Honesty about privacy: the ID is a dialing address, not anonymity. At settlement the payer and payee wallet addresses are on-chain (see 50-security-privacy.mdc), so a counterparty could link an ID to a wallet after a call. Do not market IDs as anonymous.
9. Handles: optional, unique, case-insensitive, 3-20 characters of a-z 0-9 _, reserved words blocked, validated and escaped. Changing a handle never breaks contacts, blocks or receipts because they use `userId`.
10. Account deletion: the ID is tombstoned and never reissued. Contacts show "Deleted user".
11. No anonymous callers: logged-out visitors on creator pages sign in first, so every caller has an ID.
12. Not in v1: rotating an ID (a spam defense). It needs an alias or redirect design so shared IDs and QR codes keep working. Contacts survive rotation because they use `userId`.

## Open question
- Alphanumeric (proposed) or numeric, phone-like? Numeric is easier to type and say aloud, but 9-10 digits is enumerable (1e9 to 1e10) and leans on rate limits. A numeric vanity alias could be added later.
