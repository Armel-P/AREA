FROM node:24-alpine AS frontend

WORKDIR /app/web

COPY web/package*.json ./

RUN npm ci

COPY web/ .

ARG VITE_THEME=""
ENV VITE_THEME=$VITE_THEME

RUN npm run build


FROM rust:1.98-bookworm AS builder

WORKDIR /app/backend

COPY backend/ .
COPY ./migrations ./migrations

RUN cargo build --release


FROM rust:1.98.0-slim-bookworm AS runtime

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder \
  /app/backend/target/release/area \
  /usr/local/bin/area

COPY --from=frontend \
  /app/web/dist \
  /app/web/dist

ENV RUST_LOG=info

EXPOSE 8080

CMD ["area"]
