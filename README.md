# CHoMU Store
Public data repo: GitHub Releases = apps, Issues = reviews/broadcasts.
- `web-store/` — storefront (static, deploy to Vercel)
- `cloudflare-worker/` — login-free review relay (keeps the token secret)

Release convention: tag `app-<slug>-v<ver>`, assets `*.apk`, `icon.png`, `promo.mp4`, `shot-N.png`; body ends with `<!--CHOMU {"n","v","c","slug","yt"}-->`.
Issues: `BROADCAST:GLOBAL`, `REVIEWS:<slug>`.
