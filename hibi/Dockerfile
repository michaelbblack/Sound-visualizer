# Builds the single-file server from src/ and runs it on Bun.
FROM oven/bun:1.4.4-alpine AS build
WORKDIR /app
COPY build.ts ./
COPY src ./src
RUN bun build.ts

FROM oven/bun:1.4.4-alpine
WORKDIR /app
COPY --from=build /app/dist/function.ts ./function.ts
USER bun
CMD ["bun", "function.ts"]
