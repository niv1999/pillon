# Pillon

Pillon is a medication and vitamin tracker for one person. It runs as an iPhone Home Screen app in US English. Medication names and notes accept both English and Hebrew. The app supports daily and selected-weekday schedules, multiple doses, a reminder toggle at each time, undo, a weekly calendar, and up to a year of history. Choose a pill shape and then tap a color.

## Development

Use Node.js 22 or later. Run `npm ci`, `npm run check`, then `npm run dev`. The checklist works in a local preview before push is configured.

## Personal installation

1. On a Cloudflare Workers Free account, generate a setup key and VAPID credentials with `npm run keys -- ../pillon-secrets.json https://pillon.pages.dev`. Keep the generated file private and outside the repository. An optional separate `PILLON_TEST_KEY` allows testing notifications without using the owner's schedule.
2. Deploy the reminder Worker with `npm run deploy -- --secrets-file ../pillon-secrets.json`. Deploy the front end to the Pillon Cloudflare Pages project with `npm run deploy:pages`. Pillon's public address is [pillon.pages.dev](https://pillon.pages.dev/).
3. On the iPhone, open that URL in Safari. Choose **Share → Add to Home Screen**, then open Pillon from its new icon.
4. In **Settings**, paste the 10-character `PILLON_SETUP_CODE` and tap **Connect**. Use `PILLON_TEST_CODE` on a separate test phone. Tap **Enable notifications**, allow alerts, then tap **Send a test notification** to check the full path on the phone.

Tapping a reminder opens the specific dose in Pillon, where **Taken** and **Snooze** are available. iPhone web notifications require installation on the Home Screen, and receipt depends on iOS notification settings and an internet connection. A dose status changed offline is queued for sync when the app reconnects, so a notification already sent before the update can still appear.

Medication names, notes, color selections, and history live in IndexedDB on the device and are scoped to the app's address. Entries from the earlier Workers preview are accessible at its original address with `?legacy=1`. The reminder Worker receives the push subscription, time zone, anonymous slot schedules, and recent completion or snooze flags. The service worker uses local data to add the medication name on the phone when available. Cloudflare schedules the next due reminder without the app staying open. The setup key protects the private reminder schedule.
