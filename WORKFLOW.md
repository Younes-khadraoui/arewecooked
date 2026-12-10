# AreWeCooked.com Workflow

## Scope and Execution Model

This workflow reflects the Phase 1 scoping outcome for the MVP: a premium editorial AI-news dashboard with no production LLM-generated summaries. A bounded local-only prototype comparing Qwen3 4B and Gemma 3 4B is approved; it must not change daily ingestion, write to Supabase, or expose summaries publicly.

Project goals:
- Build a performant public-facing editorial feed for curated AI and software-engineering developments.
- Support an admin moderation portal for triage and approval workflows.
- Maintain a resilient, serverless daily ingestion cycle powered by GitHub Actions.
- Stay within a zero-cost/free-tier architecture and strict operational discipline.

---

## Milestone 0: Alignment and Technical Setup

### Checklist
- [x] Confirm final stack choice: Next.js App Router with Tailwind CSS
- [x] Confirm design direction: premium dark+light editorial experience with warm coffee-inspired palette
- [x] Confirm that admin-only authentication is in scope for the moderation portal
- [x] Confirm production summarization remains deferred; approve an offline Qwen3 4B vs. Gemma 3 4B prototype
- [ ] Create production-ready environment variables and Supabase project shell
- [ ] Set repository conventions: ESLint, TypeScript strict mode, Prettier, CI checks

### Deliverables
- Local project bootstrapping in Next.js App Router
- Deployment target selected: Netlify
- Supabase project initialized with Postgres + Auth + RLS
- GitHub Actions baseline workflow prepared for scheduled automation

---

## Milestone 1: Foundation and Design System

### Checklist
- [x] Initialize Next.js App Router project
- [x] Configure TypeScript strict settings and project structure
- [x] Install and configure Tailwind CSS
- [x] Add a professional component layer using shadcn/ui with Radix primitives
- [x] Install Supabase browser/server client libraries and generate typed client helpers
- [ ] Define local design tokens for spacing, color, radius, border, typography, and motion
- [x] Implement both light and dark theme variants
- [x] Build a premium shell with navigation, content framing, and editorial layout patterns
- [x] Build a responsive layout for desktop and mobile reading experiences

### Design expectations
- Editorial layout inspired by Linear/Vercel but grounded in warm neutral, coffee-toned surfaces
- High-contrast typography and clear information hierarchy
- Consistent spacing scale and generous whitespace
- Minimal noise with strong component boundaries and readable density

---

## Milestone 2: Database and Content Model

### Checklist
- [x] Define the core `entries` table schema in a Supabase migration
- [x] Define moderation and status fields (`pending`, `published`, `rejected`)
- [x] Define source metadata fields (`source_name`, `original_url`, `source_excerpt`, `published_at`, `feed_kind`)
- [x] Add deduplication constraint and query indexes for `original_url` and review/publication queues
- [x] Add moderation metadata (`reviewed_by`, `reviewed_at`, `review_notes`, `deleted_at`)
- [x] Add `cron_logs` table for ingestion diagnostics
- [x] Use `cron_logs` as the ingestion run history; no separate `feed_runs` table is needed
- [x] Add RLS policies for read-only public access and admin-only write paths
- [x] Add strict database constraints for statuses, source kinds, timestamps, and log counts
- [ ] Apply migration to Supabase and verify access using public, admin, and service-role credentials

### Proposed content model
- `id` (UUID or bigint primary key)
- `title`
- `source_name`
- `original_url` (canonical source article URL; unique)
- `source_excerpt` (optional source-provided description, never LLM-generated)
- `published_at`
- `feed_kind`
- `status` (`pending`, `published`, or `rejected`)
- `created_at`
- `updated_at`
- `deleted_at`
- `reviewed_by`, `reviewed_at`, `review_notes`

---

## Milestone 3: Public Feed Experience

### Checklist
- [x] Build the public homepage list view
- [x] Sort entries chronologically by publication time or freshness signal
- [x] Render a minimal but premium article card style
- [x] Display original titles, source metadata, optional source-provided excerpts, and dates clearly
- [x] Limit the homepage preview to five articles and link to the filtered, paginated article archive
- [x] Filter the homepage and article archive by platform/source and publication order
- [x] Search article titles on the homepage, public archive, and admin review queues
- [x] Add platform filtering and pagination to the public archive and admin review queues
- [ ] Support article detail pages for expanded reading
- [x] Use server-rendered Supabase content to avoid client-side loading jank
- [x] Ensure semantic HTML and keyboard accessibility across public pages

### Public UX principles
- Fast first render, no loading skeletons on initial page load
- Heavy emphasis on readability and trust signals
- Clear content segmentation between “news”, “signals”, and “source references”

---

## Milestone 4: Ingestion Pipeline (Daily Batch)

### Checklist
- [ ] Define target feeds and ingestion sources
- [x] Create feed fetcher abstraction for RSS, Atom, and JSON endpoints
- [x] Normalize metadata into a single internal content shape
- [x] Deduplicate against the database using `original_url`
- [x] Filter out non-relevant low-quality entries (Hacker News requires >150 points and AI-related query; Reddit uses the Top 24h listing, excluding stickied and out-of-window posts)
- [x] Enqueue or directly insert valid rows with default `status: 'pending'`
- [x] Log batch execution details to `cron_logs`
- [x] Handle HTTP failures and rate-limit anomalies with human-readable diagnostics
- [x] Gate the automation behind a strict `cron: '0 4 * * *'` schedule
- [x] Add a manual diagnostic trigger path for on-demand execution

### v1 ingestion sources
- OpenAI Blog
- Anthropic Blog
- Google DeepMind Blog
- Meta AI
- Mistral
- Hacker News Algolia (AI‑related stories, high-score filter)
- Reddit r/MachineLearning and r/LocalLLaMA (top 24h)
- Hugging Face Daily Papers
- arXiv CS.AI, CS.SE RSS feeds

### Operational requirements
- Daily batch only; no realtime polling or daemon processes
- Idempotent ingestion with a canonical content signature
- Failures must surface clear logs and anomalies rather than silently succeed
- Each run should be inspectable in admin telemetry

### Local summarization prototype (non-production)
- [x] Add a local comparison harness using Ollama and one fixed prompt for both models
- [x] Compare the models on identical full, partial, and missing-excerpt examples
- [x] Evaluate factual grounding, caveat retention, useful abstention, summary length, and local runtime
- [ ] Review results and decide separately whether production summarization should be scoped
- Constraint: use only `source_excerpt`; do not crawl article URLs, write summaries to Supabase, alter ingestion, or publish generated content

### Local category classification prototype
- [x] Test Qwen3 4B with a fixed category taxonomy and structured JSON output
- [x] Add primary category, up to two secondary categories, confidence, and manual-review flags
- [x] Verify missing excerpts are skipped without database or public-site writes
- [x] Batch multiple articles per local model request, omit generated explanations, and make live writes opt-in
- [x] Benchmark the optimized classifier on a read-only sample before resuming the backlog
- [x] Add safe split-and-retry for malformed model batches; retry a malformed single-article response once; dry-runs never write to DB
- [x] Compare Qwen3 1.7B on the same sample; it was faster but agreed on only one of three primary labels
- [x] Include source name/feed kind in classification; force arXiv/Hugging Face Daily Papers primary category to Research
- [x] Rerun the six questionable examples locally in read-only mode; the identified research items now classify as Research
- [x] Soft-delete old uncategorized pending entries older than 7 days after explicit approval; categorized records were preserved
- [x] Add a gated daily Qwen3 4B GitHub Actions classification job for uncategorized articles from the last 7 days
- [x] Run a local read-only seven-day sample: five classifications and one missing-excerpt skip in about 132 seconds
- [x] Run the GitHub Actions category-dry-run: 6/6 classified, 0 failures, 112 seconds inference, 4m18s total job, and no database writes
- [ ] Review sample labels and calibrate category rules before enabling database writes
- [x] Push metadata-aware classifier changes and rerun the GitHub Actions category-dry-run; first rerun classified 5/6 and exposed a malformed single-article response
- [ ] Push bounded single-article retry fix and rerun the GitHub Actions category-dry-run before enabling writes
- [ ] Set `ENABLE_DAILY_CLASSIFICATION=true` only after the runtime dry-run is accepted
- [ ] Calibrate ambiguous taxonomy rules on a larger representative sample
- [ ] Review the 4,700-item backlog strategy before running classification at scale

---

## Milestone 5: Admin Moderation Portal

### Checklist
- [x] Implement secure `/admin` route shell and email/password sign-in page
- [x] Add role-protected admin session flow using Supabase Auth and trusted `app_metadata.role`
- [x] Provide a server-side-only utility to grant admin metadata to an existing account
- [x] Build a queue of pending items with card-based review layout
- [x] Add approve / reject actions with binary state transitions
- [x] Allow inline editing of title and source URL for pending and published entries
- [x] Support confirmed soft-delete and hard-delete operations for published records
- [x] Add keyboard shortcuts: `J/K` for navigation, `A` for approve, `X` for reject
- [x] Add pending/rejected status filters, audit view, and queue empty/error states
- [x] Add platform filters and pagination to pending/rejected admin queues
- [x] Expose admin reliability logs and ingestion run status

### Moderation behavior
- Default ingestion items are inserted as `pending`
- Only explicitly approved items become public
- Rejected items remain visible to admins for auditability and cleanup
- Deletions must preserve or document data handling policies based on product expectations

---

## Milestone 6: Telemetry, Health, and Diagnostics

### Checklist
- [x] Define telemetry schema and log fields for `cron_logs`
- [x] Track parsed feed counts, anomalies, network issues, and final status
- [x] Add a visible system health surface in the admin panel
- [x] Provide badges for failed feed fetches, retries, and ingestion errors
- [x] Add manual invocation admin action to trigger the daily job for diagnostics
- [x] Add a run history screen for recent execution health

### Logged telemetry fields
- Timestamp
- Feeds parsed
- Feed anomalies or partial failures
- Network or API failure labels (e.g., HTTP 503, timeout, malformed payload)
- Final run status
- Optional field: token or API cost metrics if present in v1

---

## Milestone 7: Resilience, Security, and Hardening

### Checklist
- [x] Enforce RLS across sensitive admin tables
- [x] Restrict admin routes to authenticated sessions only
- [x] Handle upstream feed outages with graceful failover and logging
- [x] Validate and normalize ingested titles, URLs, dates, and excerpts before inserting into Postgres
- [x] Add rate-limit awareness and retry policy for external fetches
- [x] Add guardrails around malformed or malicious source content
- [x] Keep server-side service-role secrets out of public frontend code and bundles
- [x] Run linting, type-checking, ingestion tests, and production build

---

## Milestone 8: Launch Readiness

### Checklist
- [x] Add a dedicated 30-day historical seed utility (`npm run seed`) with source-supported date ranges and idempotent inserts
- [x] Validate feed quality and dedupe behavior against historical data with deterministic 30-day ingestion tests
- [x] Confirm the public site renders correctly in light and dark modes, and persists the selected theme
- [x] Validate authenticated admin queue rendering, status/platform filters, and J/K selection navigation without submitting moderation actions
- [ ] Validate approve/reject mutations end-to-end
- [ ] Validate Netlify deployment and Supabase connectivity
- [x] Confirm the GitHub Actions ingestion workflow is enabled and its latest manual run completed successfully
- [ ] Confirm cron schedule is active and executed once per day at 04:00 UTC
- [ ] Perform a final production smoke test on key public and admin routes

---

## Delivery Freeze

The implementation should not proceed to database or UI coding before the above checklist is accepted. The project remains intentionally staged and should be validated at each milestone before the next one is started.
