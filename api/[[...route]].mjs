// Vercel serverless entry: wraps the prebundled Hono app (apps/server/dist)
// so every /api/* request (plus auth, RPC, uploads) is handled by one function.
// The web SPA is served separately by Vercel's CDN from apps/web/dist.
import { createApp } from "../apps/server/dist/index.mjs";

const app = createApp();

export default (request) => app.fetch(request);
