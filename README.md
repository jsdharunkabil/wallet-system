# Wallet System

A wallet API with a double-entry ledger, built with Node.js, TypeScript,
Express and PostgreSQL.

**Live:** https://wallet-system-k40y.onrender.com/health

## Highlights
- Double-entry, append-only ledger; money stored as integer paise
- Row locks taken in a fixed order to prevent overdrafts and deadlocks
- Idempotency keys so retries never pay twice
- JWT auth, with rate limiting on failed logins
- Concurrency tests run in GitHub Actions

## API
| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register | Create a user and wallet |
| POST | /auth/login | Get a token |
| GET | /me | Balance |
| POST | /wallet/topup | Add money (simulated) |
| POST | /wallet/transfer | Send money |
| GET | /wallet/transactions | History |

Top-up and transfer need an `Idempotency-Key` header.

## Run locally
1. `npm install`
2. Copy `.env.example` to `.env` and set `JWT_SECRET`
3. `docker compose up -d`
4. `npm run migrate`
5. `npm run dev`

Tests need a `wallet_test` database:
`docker compose exec postgres createdb -U wallet wallet_test`