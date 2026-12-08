# CHoMU review server

Zero-dependency Node 18+ server. Stores ratings and reviews in `data/reviews.json`.

Start command: `node server.js`

Environment variables:
- `PORT`: set by most hosts automatically
- `ADMIN_KEY`: a long random secret, needed for developer replies and deleting reviews
- `DATA_DIR`: folder for reviews.json. Point it at a persistent disk, or reviews vanish on redeploy
- `ORIGIN`: your website address (default `*`)

Endpoints: `GET /health`, `GET /summary`, `GET /reviews/<slug>`, `POST /review`,
`POST /reply` (header `x-admin-key`), `DELETE /review/<id>` (header `x-admin-key`).

After it is live, put its https link into `RV_URL` in `web-store/index.html`.
