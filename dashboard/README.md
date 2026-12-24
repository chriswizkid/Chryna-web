# Chryna Dashboard

The Next.js dashboard for the Chryna Discord bot. The dashboard is kept in its own directory so the bot can continue running from the repository root on Wispbyte.

## Requirements

- Node.js 22 LTS (Node.js 20.9 or newer is supported by this project)
- A Discord application with OAuth2 configured
- The Chryna bot installed in the servers you want to manage

## Local setup

1. Copy `.env.example` to `.env.local` and fill in the values.
2. In the Discord Developer Portal, add this redirect URL to the OAuth2 redirect list:
   `http://localhost:3000/api/auth/discord/callback`
3. Install dependencies and start the dashboard:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DISCORD_CLIENT_ID` | Discord application/client ID |
| `DISCORD_CLIENT_SECRET` | Discord OAuth client secret; server-side only |
| `DISCORD_REDIRECT_URI` | Exact OAuth callback URL |
| `SESSION_SECRET` | Long, random secret used to encrypt the login session cookie |
| `DISCORD_BOT_TOKEN` | Bot token used by server-side Discord API checks; `DISCORD_TOKEN` is accepted as a fallback |
| `CHRYNA_OWNER_IDS` | Comma-separated Discord user IDs for the three global owners; server-side only |
| `DATABASE_URL` | Neon pooled connection string for the shared Chryna database |
| `PG_POOL_MAX` | Optional dashboard connection-pool limit (defaults to 4) |
| `PGSSLMODE` | Set to `require` for Neon; use `disable` only for local Postgres |

Never commit `.env`, `.env.local`, bot tokens, OAuth secrets, or session secrets.

## Checks

```bash
npm run check
npm run build
```

`npm run check` runs ESLint and TypeScript validation. A production build also validates the Next.js application and route handlers.

## Security notes

- OAuth tokens are stored only inside an encrypted, HTTP-only session cookie.
- Global owner IDs and bot credentials are read only on the server.
- The dashboard route verifies the signed-in user's Discord server access and verifies that Chryna is installed before rendering the management workspace.
- Every future guild-scoped API route must repeat server-side authorization; hiding a page or button is not an authorization check.
