# 운영용 이미지. scripts/prod.sh 가 커밋마다 app 과 migrate 를 만든다(docs/stages/stage-deploy.md).
# 설치는 Bun, 빌드와 실행은 Node. 버전은 package.json 의 engines·packageManager 와 함께 올린다.
FROM node:26.13.0-slim AS manifests
COPY --from=oven/bun:1.4.4 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /repo
COPY package.json bun.lock bunfig.toml ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/llm/package.json packages/llm/
COPY packages/shared/package.json packages/shared/
COPY packages/speech/package.json packages/speech/
COPY packages/tools/package.json packages/tools/

FROM manifests AS deps
RUN bun install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# 빌드도 환경변수를 검증하므로 형식만 맞는 가짜 값을 이 명령에만 준다. 진짜 값은 컨테이너를 켤 때만 들어간다.
# 접속 주소와 계정(APP_ORIGIN, APP_ALLOWED_LOGIN)도 실행할 때 읽는다.
RUN cd apps/web && env JARVIS_STANDALONE=1 \
    DATABASE_URL=postgres://build:build@127.0.0.1:1/build \
    LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=build-placeholder-not-a-key \
    WEB_SEARCH_PROVIDER=tavily TAVILY_API_KEY=build-placeholder-not-a-key \
    STT_PROVIDER=off TTS_PROVIDER=off \
    node node_modules/next/dist/bin/next build

# DB 마이그레이션 1회 실행용. drizzle-kit 이 필요해 앱과 나눈다.
FROM manifests AS migrate
RUN bun install --frozen-lockfile --filter @jarvis/db
COPY packages/shared packages/shared
COPY packages/db packages/db
WORKDIR /repo/packages/db
USER node
CMD ["node", "node_modules/drizzle-kit/bin.cjs", "migrate"]

FROM node:26.13.0-slim AS app
WORKDIR /app
# HOSTNAME 은 Docker 가 컨테이너 id 로 채우므로 직접 정한다. 맥에는 compose 가 127.0.0.1 로만 연다.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]
