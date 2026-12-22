# syntax=docker/dockerfile:1

# Full-stack image: the Go binary serves both the JSON API and the built
# React app from one origin, so no CORS or reverse proxy is needed.
#
#   docker build -t calculator .
#   docker run --rm -p 4680:4680 calculator

# ---- 1. Build the frontend ---------------------------------------------------
# The output is static files, so build on the native platform even when
# cross-building the image.
FROM --platform=$BUILDPLATFORM node:24-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. Build the backend ----------------------------------------------------
# Go cross-compiles natively, so this stage also runs on the build platform.
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS backend
ARG TARGETOS
ARG TARGETARCH
WORKDIR /src
# Standard library only: there are no modules to download.
COPY backend/ ./
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# ---- 3. Runtime --------------------------------------------------------------
# Distroless static: no shell or package manager, runs as an unprivileged user.
FROM gcr.io/distroless/static-debian13:nonroot
WORKDIR /app
COPY --from=backend /out/server /app/server
COPY --from=frontend /app/dist /app/web
ENV PORT=4680 \
    STATIC_DIR=/app/web
EXPOSE 4680
USER nonroot:nonroot
ENTRYPOINT ["/app/server"]
