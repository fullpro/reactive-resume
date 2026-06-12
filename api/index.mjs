// Vercel serverless entry: wraps the prebundled Hono app (apps/server/dist)
// so every /api/* and /uploads/* request is handled by one function. The web
// SPA is served separately by Vercel's CDN from apps/web/dist.
//
// Vanilla Vercel functions cannot catch multiple path segments via filename,
// so vercel.json rewrites /api/:path* and /uploads/:upath* to this function.
// Vercel preserves the original URL through the rewrite (the matched segments
// are merely appended as query parameters); rebuildUrl is a safety net for
// the case where only the destination path arrives.
//
// Named per-method exports opt this function into Vercel's web-standard
// handler mode (Request in, Response out); a default export would be invoked
// Node-style with (IncomingMessage, ServerResponse), which Hono cannot consume.
import { createApp } from "../apps/server/dist/index.mjs";

const app = createApp();

const rebuildUrl = (request) => {
	const url = new URL(request.url);
	if (url.pathname !== "/api" && url.pathname !== "/api/") return null;

	const apiPath = url.searchParams.get("path");
	const uploadsPath = url.searchParams.get("upath");
	if (apiPath === null && uploadsPath === null) return null;

	url.searchParams.delete("path");
	url.searchParams.delete("upath");
	url.pathname = apiPath === null ? `/uploads/${uploadsPath}` : `/api/${apiPath}`;
	return url;
};

const handler = (request) => {
	const rebuilt = rebuildUrl(request);
	if (!rebuilt) return app.fetch(request);

	const hasBody = request.method !== "GET" && request.method !== "HEAD";
	const rebuiltRequest = new Request(rebuilt, {
		method: request.method,
		headers: request.headers,
		...(hasBody ? { body: request.body, duplex: "half" } : {}),
		redirect: "manual",
	});

	return app.fetch(rebuiltRequest);
};

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export const HEAD = handler;
