#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter db exec drizzle-kit migrate --config ./drizzle.config.ts
