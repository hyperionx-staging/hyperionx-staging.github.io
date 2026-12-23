# HYPERIONX staging

Staging preview of the HYPERIONX development branch. **Not production**, holds no real user data.

- URL: https://hyperionx-staging.github.io/
- Production (separate): https://arsenchik-cmd.github.io/workout-log/
- Source commit and version: see `version.json` and the "STAGING" label on every screen.
- Cloud sync and sign-in are switched off in this copy (`js/fb-config.js` sets `HX_FB` to `null`), so it never reads or writes Firebase data.
- Data typed here stays in the visiting browser only, on a separate origin from production.
