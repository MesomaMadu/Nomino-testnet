# Nomino Lab

Lab is an independent Android application for ARM phones on Android 14 and later. Install it beside Nomino. The app ID and browser callback scheme are both `io.nomino.app.lab`. App storage, device IDs and notification channels are separate. Both apps use the same Nomino service. Changes to contacts, display name, avatar, rate, privacy, voice passes and call history are visible in both apps for the same account.

## Test a call

1. Sign in with Google or email on two phones using different accounts. Finish onboarding and confirm each account's rate in Profile.
2. Accept the biometric prompt to protect subsequent opens. Cancel to keep the current session. Android must have a face or fingerprint enrolled. Profile lets you change the setting. Signing out revokes the saved refresh token and requires a new provider sign-in.
3. For a normal free call, have the recipient save the caller in People. Dial by handle or voice ID. A guest can also use the temporary pass issued to them in Wallet.
4. To test a non-contact rate, keep both Lab apps open. Set incoming calls to Everyone and enable **Allow Lab calls** in the recipient's Wallet. This opt-in applies to one device per account. The recipient must not have saved the caller as a free contact.
5. In the caller's Wallet set a limit from 0.1 to 50 USDC, inclusive. Try 0.099999, 0.1, 50 and 50.000001. Only the two middle amounts should work. Dial the recipient and review the quoted rate before calling.
6. Answer, check audio both ways, mute and switch speaker. Interrupt networking, restore it and end the call. Check history, redial and test a declined or missed call. Release the test limit or disable receiving when finished.

## Scope

Lab escrow is a reusable server-validated simulation limit in micro-USDC. It reserves no funds. An invited device must opt in. The server checks device, rate, budget and privacy again at answer. It caps the session at whole seconds affordable at the quoted rate, subject to the existing free-call maximum. Simulated usage is elapsed time at the quote, capped at the limit. Reconnection time can be included. The real rate for this call is zero. No vouchers, charges, payout, approvals or contract changes are involved. Regular paid calls stay gated. Never enter a funded key in a development build.

## Build

Open `android/lab` as a standalone Gradle project with JDK 21 and Android SDK 35. Run `gradle assembleDebug` from that directory. The module shares native audio, networking, models and theme utilities with the original application. It has its own activity, view model and screens. Use the same development signing key for updates or uninstall only Lab first.

Without a Firebase client, foreground polling supports calls while the app is open. For background FCM, register an additional Android client for `io.nomino.app.lab` in the existing Firebase project, place its downloaded `google-services.json` in this directory and rebuild. Keep it out of source control. Server credentials belong on the server. Verify incoming calls with the phone locked, notifications denied and permitted, and on both Wi-Fi and mobile data.

## Verification

Run `node --test scripts/web.test.ts` and `bun test --timeout 120000 scripts/web.integration.test.ts` from the repository root. The integration suite uses a disposable database. The browser test needs a configured browser. Verify on devices before treating microphone routing, push delivery, biometric enrollment or settlement as validated.
