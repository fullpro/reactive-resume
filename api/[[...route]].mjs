// Vercel serverless entry: wraps the prebundled Hono app (apps/server/dist)
// so every /api/* request (plus auth, RPC, uploads) is handled by one function.
// The web SPA is served separately by Vercel's CDN from apps/web/dist.
//
// Named per-method exports opt this function into Vercel's web-standard
// handler mode (Request in, Response out); a default export would be invoked
// Node-style with (IncomingMessage, ServerResponse), which Hono cannot consume.
import { createApp } from "../apps/server/dist/index.mjs";

const app = createApp();

const handler = (request) => app.fetch(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export const HEAD = handler;
