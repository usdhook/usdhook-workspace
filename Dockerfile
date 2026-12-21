# Stage 1: Build Vite React SPA
FROM --platform=$BUILDPLATFORM node:22-alpine AS web-builder
WORKDIR /web
COPY web/package.json web/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY web/ ./
RUN npm run build

# Stage 2: Build Go single binary (pure Go, CGO_ENABLED=0, embeds web/dist)
FROM --platform=$BUILDPLATFORM golang:1.23-alpine AS go-builder
ARG TARGETOS=linux
ARG TARGETARCH=amd64
ARG GOPROXY=https://proxy.golang.org,direct
ENV GOPROXY=${GOPROXY}
WORKDIR /src
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
COPY --from=web-builder /web/dist ./web/dist
RUN mkdir -p /data && \
    CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -trimpath -ldflags="-s -w" -o /out/usdhook ./cmd/server

# Stage 3: Minimal non-root runtime image
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=go-builder /out/usdhook /usdhook
# Pre-create /data owned by nonroot (65532:65532) so Docker named volumes inherit writable permissions
COPY --from=go-builder --chown=65532:65532 /data /data
EXPOSE 8080
ENTRYPOINT ["/usdhook"]
CMD ["serve"]
