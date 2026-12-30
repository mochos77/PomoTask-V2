FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
ARG POMO_PROJECT_ID
ARG POMO_DATABASE_ID
ARG POMO_AUTH_DOMAIN
ARG POMO_WEB_API_KEY
ARG POMO_APP_ID
RUN npm install -g bun@1.5.0 && bun install --frozen-lockfile \
    && npm run lint && npm test && npm run build:live \
    && mkdir /runtime && mv dist node_modules package.json server.ts /runtime/

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --chown=node:node --from=build /runtime/ ./
USER node
EXPOSE 8080
CMD ["node","server.ts"]
