# social-scheduler-backend

Fastify + SQLite backend for the Social Scheduler app. Frontend lives at
[Joaomachado93/social-scheduler](https://github.com/Joaomachado93/social-scheduler).

## Local dev

```bash
pnpm install
cp .env.example .env   # fill in JWT_SECRET etc.
pnpm dev               # http://localhost:3001
```

Tests: `pnpm test`.

## Deploy (Fly.io)

Prerequisites: `flyctl` installed, `fly auth login` done, payment method on file
(free tier only).

```bash
fly launch --no-deploy              # claims the app name from fly.toml
fly volumes create scheduler_data --size 1 --region lhr
fly secrets set \
  JWT_SECRET="$(openssl rand -hex 32)" \
  APP_URL="http://localhost:5173,https://joaomachado93.github.io"
fly deploy
```

After deploy, the URL is `https://social-scheduler-backend.fly.dev`. Point the
frontend at it by setting `VITE_API_URL` in the frontend repo's deploy workflow.

## CORS

`APP_URL` accepts a comma-separated list of allowed origins — include both the
local dev URL and the production Pages URL.

## Environment

See `.env.example`. Required for production: `JWT_SECRET`, `APP_URL`. OAuth
credentials (`META_*`, `GOOGLE_*`) only needed once platforms are wired.
