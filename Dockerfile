FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10.32.0
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ZOVANY_DEMO=1 ZOVANY_LOCAL_DB=1 USE_META_MOCK=true
WORKDIR /app
COPY . .
RUN DATABASE_URL=postgresql://localhost/zovany_demo pnpm install --frozen-lockfile
RUN DATABASE_URL=postgresql://localhost/zovany_demo pnpm test
RUN NODE_OPTIONS=--max-old-space-size=4096 DATABASE_URL=postgresql://localhost/zovany_demo NEXTAUTH_URL=http://127.0.0.1:3194 NEXTAUTH_SECRET="$(openssl rand -hex 32)" TOKEN_ENCRYPTION_KEY="$(openssl rand -hex 32)" pnpm build
RUN mkdir -p /state && chown -R node:node /state .next
USER node
ENV DEMO_FILE=/state/login
CMD ["sh","-ec","pnpm db:deploy && pnpm db:seed && exec pnpm start -H 0.0.0.0 -p 3194"]
