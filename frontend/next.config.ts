import type { NextConfig } from "next";
import path from "path";

const API_UPSTREAM =
  process.env.INTERNAL_API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001";

const repoRoot = path.resolve(__dirname, "..");

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    "/api/**": [
      "../backend/dist/**/*",
      "../backend/node_modules/**/*",
      "../backend/package.json",
    ],
  },
  cacheComponents: false,
  partialPrefetching: false,
  serverExternalPackages: [
    "@nestjs/core",
    "@nestjs/common",
    "@nestjs/platform-express",
    "@nestjs/typeorm",
    "@nestjs/config",
    "@nestjs/websockets",
    "@nestjs/microservices",
    "typeorm",
    "pg",
    "class-transformer",
    "class-validator",
    "express",
    "reflect-metadata",
    "stripe",
    "groq-sdk",
    "luxon",
  ],
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    // In production, /api/* is served by the Vercel serverless function
    // at frontend/api/[[...path]].ts (same project, same origin).
    // Locally we still proxy to the Nest dev server on :3001.
    if (process.env.NODE_ENV === "production") return [];
    return [
      { source: "/api/:path*", destination: `${API_UPSTREAM}/:path*` },
    ];
  },
};

export default nextConfig;
