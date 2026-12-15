# Local setup

Start in an unused checkout with a new database. Never point this baseline at an existing installation. The SQL represents a complete initial schema for fresh databases. It cannot upgrade historic deployments.

## Docker

After startup, http://127.0.0.1:3194/Zovany.html serves the calculator for real local CSV files. The reporting database remains separate. Local mode rejects AI calls even if credentials are present. Outside local mode, using server AI credentials via the shared resolver requires explicit opt-in with ZOVANY_ALLOW_SERVER_AI=1. Never point a checkout at a production environment.

Run ./start.sh from the repository root. The script creates .env.demo and separate volumes for PostgreSQL and a random demo login. The same Compose project name shares data across checkouts. Keep these files private. Port 3194 must be free. Use ./start.sh logs to inspect a failure and ./start.sh stop to pause the stack. To back up the demo database locally run the following in a private directory with the checkout as your working directory.

```sh
umask 077
docker compose --env-file .env.demo exec -T db pg_dump -U zovany -Fc zovany_demo > ../zovany-demo.dump
```

Keep the dump outside Git. For a restore rehearsal use a separate empty database with pg_restore. Retain the matching version and configuration. No automatic reset or production upgrades are included.

## Native setup

Use Node 22, pnpm 10.32.0 and a local PostgreSQL database named zovany_demo owned by your local database role. Export DATABASE_URL for that empty database using 127.0.0.1. Use a private shell session.

```sh
export ZOVANY_LOCAL_DB=1 NEXT_PUBLIC_ZOVANY_DEMO=1 USE_META_MOCK=true
export NEXT_TELEMETRY_DISABLED=1 META_ALLOW_WRITES=false MANUS_DISABLED=true
export NEXTAUTH_URL=http://127.0.0.1:3194
export AUTH_URL="$NEXTAUTH_URL"
export NEXTAUTH_SECRET="$(openssl rand -hex 32)"
export AUTH_SECRET="$NEXTAUTH_SECRET"
export TOKEN_ENCRYPTION_KEY="$(openssl rand -hex 32)"
pnpm install --frozen-lockfile
pnpm db:deploy
pnpm db:seed
pnpm test
pnpm build
pnpm typecheck
pnpm start -H 127.0.0.1 -p 3194
```

Read the generated password from .demo-login locally. In a second terminal run node scripts/smoke-local.mjs. Use yesterday's report. Live refresh requires external accounts. The demo rebuilds the latest 30 dates on startup. It does not erase older records. The API filter is for local demonstration only. Keep the port private and do not add real credentials.
