# Are We Cooked?

A daily, editor-reviewed reading list about AI and software engineering. Articles retain their original headlines and link to their original sources. Production ingestion and the public site do not generate summaries; a local-only Qwen3 4B vs. Gemma 3 4B experiment is kept separate from production.

## Local development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Validation

```bash
npm run lint
npm run typecheck
npm run build
```

The project uses Next.js App Router, TypeScript, and Tailwind CSS. Netlify deployment is configured in `netlify.toml`; public content and admin features are being implemented in staged milestones documented in `WORKFLOW.md`.

## Supabase database

Apply the SQL migration in `supabase/migrations/` to the Supabase project before connecting application data access. Public access is limited by RLS to published, non-deleted entries. Admin policies require the trusted Supabase `app_metadata.role` claim to equal `admin`; user-editable profile metadata is not used for authorization. The ingestion job should use the Supabase service role only in a protected server-side environment.

The Supabase browser and server clients use `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The client setup also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` for projects still using the legacy anon key name. Keep local values in the ignored `.env.local` file; never commit or share the service-role key.

## Admin access

There is no public sign-up flow. Disable new user sign-ups in Supabase Auth settings, create the admin account in Supabase Auth, then add `SUPABASE_SERVICE_ROLE_KEY` to the ignored `.env.local` file and grant the trusted admin claim:

```bash
npm run grant-admin -- editor@example.com
```

The provisioning script updates the existing account's `app_metadata.role` using the Supabase Auth Admin API directly. `SUPABASE_SERVICE_ROLE_KEY` can contain the newer `sb_secret_…` key or the legacy `service_role` key. Do not put either in a `NEXT_PUBLIC_` variable or Netlify. Sign in at `/admin/login` with the provisioned account.

The Supabase JavaScript client version used here requires Node.js 22 or newer; Netlify is configured to build with Node 22.

## Daily content ingestion

The GitHub Actions workflow runs once daily at 04:00 UTC and can also be started from the admin portal. Configure the repository variable `NEXT_PUBLIC_SUPABASE_URL` and the secret `SUPABASE_SERVICE_ROLE_KEY` before enabling it. For the admin trigger, set `GITHUB_ACTIONS_TOKEN` in the server environment to a fine-grained GitHub token with Actions read/write permission for this repository. Apply `supabase/migrations/20261006133000_grant_ingestion_service_role.sql` to projects that already applied the initial content migration; it grants the batch job database access without exposing the key to the application.

The current batch covers verified OpenAI, Google DeepMind, and Mistral RSS feeds; Hacker News, Reddit, Hugging Face Daily Papers, and arXiv APIs. Transient network errors, HTTP 408/425/429, and server errors receive up to two retries with exponential backoff and `Retry-After` support. Every run is logged to `cron_logs`; records are deduplicated by `original_url` and inserted as pending. Other corporate sources will be added when a stable public RSS/API endpoint is available.

Run locally with `npm run ingest` (set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`). Run parser tests with `npm run test:ingestion`.

Daily category classification uses local Qwen3 4B in GitHub Actions and only selects uncategorized articles published within the last seven days. It is disabled by default. To test its runtime without database writes, manually dispatch the workflow and choose `category-dry-run`. After reviewing the run duration and results, set the repository Actions variable `ENABLE_DAILY_CLASSIFICATION` to `true` to enable category-only updates. The classification job does not approve or publish entries.

## Local category prototype

The single-article prototype uses Qwen3 4B locally and does not fetch article pages or access Supabase:

```bash
npm run categorize:test -- ./article-samples.json
```

The input is a JSON array containing `id`, `title`, and `source_excerpt`. It prints one primary category, up to two secondary categories, confidence, review status, and a short reason.

The backlog classifier sends two entries in each Ollama request by default. Its mode is read-only unless explicitly opted into writes; a small live sample can be tested with:

```bash
npm run categorize:backlog -- --limit 4 --batch-size 2
```

It reads only uncategorized, non-deleted entries, includes source name and feed kind, truncates long excerpts at 1,200 characters, and flags truncated or low-confidence results for review. arXiv and Hugging Face Daily Papers entries are deterministically assigned Research as their primary category; other sources are classified by Qwen3 4B. Malformed structured responses are retried as smaller batches. The model can be selected with `--model qwen3:4b` or `--model qwen3:1.7b`; the smaller model was faster but less consistent in the initial comparison. It does not change data unless explicitly invoked with a bounded `--apply` selection. A full write run requires the separate `--apply-all` flag. Keep the Supabase service-role key and Ollama local; neither is needed by the public website.

The fixed taxonomy is:

- New models
- Research
- Agents
- Developer tools
- Open source
- Infrastructure
- Security and safety
- Policy and regulation
- Industry

## Local summary experiment

The comparison harness requires a local Ollama installation and the `qwen3:4b` and `gemma3:4b` models. It reads a JSON array of `{ "id", "title", "source_excerpt" }` objects and calls each model locally with the same fixed prompt:

```bash
ollama pull qwen3:4b
ollama pull gemma3:4b
npm run summarize:compare -- ./article-samples.json
```

Only `source_excerpt` is used. Entries without an excerpt are reported as skipped. The harness prints both outputs and elapsed times to the terminal; it does not fetch source URLs, access Supabase, or persist summaries. Do not use its output as published content without editorial review and a separate production-scope decision.
