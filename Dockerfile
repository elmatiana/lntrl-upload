FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM golang:1.23-alpine AS server
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
RUN CGO_ENABLED=0 go build -o /out/lntrl-server ./cmd/lntrl-server

FROM alpine:3.20
WORKDIR /app
COPY --from=web /app/dist ./dist
COPY --from=server /out/lntrl-server ./lntrl-server
ENV HOST=0.0.0.0
ENV CDN_DATA_DIR=/tmp/lntrl-cdn
EXPOSE 10000
CMD ["./lntrl-server"]
