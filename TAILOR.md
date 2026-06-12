# Tailor to Job — fork documentation

This fork of [Reactive Resume](https://github.com/amruthpillai/reactive-resume) adds one feature: paste a job description (JD), get a resume tailored to it in under a minute. Everything else is stock Reactive Resume v5.

## How it works

1. Maintain a **master resume** containing ALL your curated bullet points (~10 per experience/project). Tag it `master` so the Tailor page preselects it.
2. Open **Tailor to Job** in the dashboard sidebar (or "Tailor to job" on any resume card), paste a JD, and click **Analyze**.
3. The engine extracts weighted keywords from the JD (unigrams + bigrams, term frequency, title and tech-skill boosts, generic role words dampened) and scores every bullet. The top N bullets per experience/project are preselected; override any checkbox you like.
4. Optionally toggle **AI re-rank** (visible once you add an AI provider under Settings → Integrations) to let an LLM semantically rank the bullets instead. Failures fall back to keyword scores.
5. Click **Create tailored resume** — a copy is created (master stays untouched), named after the JD's company/title, tagged `tailored`, and the builder opens for PDF export.

### Feature code map (kept isolated for easy upstream merges)

| Location | Contents |
|---|---|
| `apps/web/src/features/tailor/` | Matching engine (keywords, bullets, score, tailor) + UI components + tests |
| `apps/web/src/routes/dashboard/tailor.tsx` | The Tailor page |
| `packages/api/src/features/tailor/` | `tailor.rerank` ORPC procedure (AI re-rank) |
| `api/index.mjs`, `vercel.json` | Vercel serverless deployment (all /api/* and /uploads/* rewritten to one function in sin1) |

Upstream files touched (the only merge-conflict candidates):
`packages/api/src/routers/index.ts` (+1 router entry), `apps/web/src/routes/dashboard/-components/sidebar.tsx` (nav item; Agents entry removed), `apps/web/src/routes/dashboard/resumes/-components/menus/dropdown-menu.tsx` (+1 menu item). `apps/web/src/routeTree.gen.ts` is generated — on conflict, regenerate via build instead of hand-resolving.

## Local development (this machine)

```sh
# Node 24 is required (system node 22 crashes the server)
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"

# Postgres runs as a brew service (no Docker installed)
brew services start postgresql@17   # DB: reactive_resume, user: prafull

pnpm dev                            # http://localhost:3000
```

`.env` is already configured (local Postgres, generated `AUTH_SECRET`/`ENCRYPTION_SECRET`, no S3, no Redis).

Checks: `pnpm --filter web exec vitest run src/features/tailor`, `pnpm --filter web typecheck`, `pnpm --filter @reactive-resume/api test`, `pnpm exec turbo boundaries`, `pnpm exec biome check <paths>`.

## Deploying to Vercel (free) + Neon (free)

One-time setup:

1. **Neon**: create a free project at neon.tech. Copy both connection strings: the **pooled** one (`...-pooler...`) and the **direct** one.
2. **Vercel**: import the GitHub fork (or `vercel link` via CLI). Framework preset: **Other**. `vercel.json` supplies the build command, output dir, function config, and SPA rewrites.
3. Project → Settings → Environment Variables (Production):

| Variable | Value |
|---|---|
| `APP_URL` | `https://reactive-resume-plum.vercel.app` (this deployment's domain) |
| `DATABASE_URL` | Neon **pooled** URL |
| `MIGRATE_DATABASE_URL` | Neon **direct** URL (used only by the build-step migration) |
| `AUTH_SECRET` | `openssl rand -hex 32` |
| `ENCRYPTION_SECRET` | `openssl rand -hex 32` (needed for saved AI providers) |
| `LOCAL_STORAGE_PATH` | `/tmp/reactive-resume-data` |
| `FLAG_DISABLE_SIGNUPS` | `false` at first → **`true` after you register** (then redeploy) |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` (repo pins pnpm 11 via `packageManager`) |

4. Set the project's Node.js version to the newest available (repo targets Node 24).
5. Deploy, register your account, import your master resume JSON (export it locally from the builder), flip `FLAG_DISABLE_SIGNUPS=true`, redeploy.

Notes:
- **Uploads/avatars**: `/tmp` storage is ephemeral on serverless — dashboard thumbnails won't persist across cold starts (cosmetic only). For persistent uploads, point the existing `S3_*` env vars at Cloudflare R2's free tier; no code changes needed.
- **Redis is not needed.** It only powers the upstream `/agent` workspace, whose nav entry this fork removes. AI re-rank works with just `ENCRYPTION_SECRET`.
- **PDF export is client-side** — no Chromium or server dependency, works fine on Vercel.
- Smoke test after deploy: `curl https://reactive-resume-plum.vercel.app/api/health`. The first request after ~5 idle minutes reports the database unhealthy for a few seconds while Neon's compute wakes from scale-to-zero — it recovers on its own.

## Pulling upstream updates

```sh
git fetch upstream
git merge upstream/main        # conflicts only plausible in the 3 files listed above
pnpm install && pnpm dev       # routeTree.gen.ts regenerates automatically
```

Avoid running `pnpm lingui:extract` — it churns 50+ `.po` files and bloats the merge surface; untranslated strings fall back to English.
