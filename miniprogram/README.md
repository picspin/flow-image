# Flow-Image Mini Program scaffold

This directory intentionally contains **only a scaffold**: no account configuration, AppID, authentication, data collection, networking, or clinical workflow integration.

The calculation engine is imported from `../shared/zero-d.mjs` and the bilingual strings from `../shared/i18n.mjs` — the same platform-neutral modules used by the web version. A production Mini Program build should copy/bundle those modules through the chosen toolchain without changing their physics, data contract, or dictionary. The `mp.*` keys already live in the shared dictionary, so the Mini Program inherits the same Chinese/English strings instead of maintaining a fork.

## Included scope

- `app.js`, `app.json`, `app.wxss`: minimal shell.
- `pages/index/`: a non-blocking research-only status view.
- `pages/index/adapter.js`: explicit shared-engine adapter seam.

## Deliberately not included

- No AppID or account setup.
- No data persistence or patient data fields.
- No production build pipeline.
- No clinical protocol recommendations.
