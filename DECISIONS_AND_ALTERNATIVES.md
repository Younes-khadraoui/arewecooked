# Decisions and Alternatives

## ADR-001: Architecture and Implementation Decisions for AreWeCooked.com

- Status: Accepted for MVP definition
- Related requirement source: `PRD.md`
- Scope: Frontend, database, ingestion, authentication, and deployment assumptions

## Context

The project requires a low-cost, premium editorial intelligence platform for AI/software-engineering developments, with a public feed and an admin moderation portal. The operating constraints call for a serverless, zero-overhead deployment strategy and a strict daily batch ingestion process. Production LLM summarization remains out of scope; an approved offline prototype will compare two local models before any integration decision.

---

## 1) Frontend: Next.js App Router + Tailwind CSS + polished component layer

### Selected technology
- Next.js App Router
- Tailwind CSS
- Optional polished UI layer such as shadcn/ui or similar headless component primitives

### Alternatives evaluated
- SvelteKit
- Remix
- Astro static-first architecture
- Full custom CSS component system without a design system layer

### Rationale for rejection
- SvelteKit: strong framework, but the team and product direction favor the Next.js ecosystem for deployment simplicity and operational familiarity.
- Remix: technically sound, but adds more abstraction for a comparatively small data-heavy editorial app where Next.js App Router on Netlify is the selected fit.
- Astro: attractive for content-heavy sites, but the need for a dynamic admin portal and server-managed moderation logic makes a full App Router solution more coherent.
- Pure custom CSS system: lower setup cost initially, but higher long-term maintenance, consistency, and accessibility overhead for a premium editorial product.

### Why this is the right choice
- Best fit for Netlify deployment and server-side rendering/ISR requirements
- Strong compatibility with a mature TypeScript environment
- Easy integration with server actions, route handling, and secure admin workflows
- Scales cleanly with a small team and low operational overhead

---

## 2) Database: Supabase Postgres with RLS

### Selected technology
- Supabase PostgreSQL
- Row Level Security (RLS)
- Authentication built on Supabase GoTrue

### Alternatives evaluated
- Firebase Firestore
- PlanetScale/MySQL
- Neon Postgres without Supabase abstraction
- Self-hosted Postgres on a VPS

### Rationale for rejection
- Firebase Firestore: good for app state, but less suitable for a relational editorial workflow with strict moderation and auditability requirements.
- PlanetScale: excellent raw database performance, but the project explicitly favors the Supabase ecosystem and integrated auth so the team can move faster without managing several infrastructure layers.
- Neon Postgres without Supabase: viable, but it would require additional auth and policy layers, reducing simplicity and increasing maintenance overhead.
- Self-hosted Postgres: too operationally heavy for a zero-overhead cost constraint and a small team.

### Why this is the right choice
- Matches explicit product constraints in the PRD
- Excellent fit for CRUD-heavy moderation and admin workflows
- Efficient row-level policy enforcement for admin-only routes and public reads
- Keeps operational overhead low while offering Postgres reliability and indexing strength

---

## 3) Ingestion: GitHub Actions + daily batch fetchers

### Selected technology
- GitHub Actions
- Daily cron schedule: `0 4 * * *`
- RSS/Atom/JSON fetchers with normalization and dedupe logic
- Postgres writes on validated content only

### Alternatives evaluated
- Vercel cron jobs
- External scheduler services
- Always-on backend worker or polling service
- Real-time ingestion daemon

### Rationale for rejection
- Vercel cron jobs: possible, but GitHub Actions is simpler for a low-cost setup and is explicitly aligned with PRD constraints.
- External scheduler services: relieve some ops work, but add cost and vendor lock-in, which is contrary to the zero-overhead requirement.
- Always-on polling daemon: conflicts with the requirement to remain serverless and cost-efficient.
- Real-time ingestion: violates the architecture constraints and is unnecessary for a curated daily intelligence feed.

### Why this is the right choice
- Matches the requirement for a strict daily batching model
- Suitable for low-cost operation and easy scheduling
- Keeps data ingestion deterministic and auditable
- Simplifies retries, failures, and logs without leaving a background service running

---

## 4) Authentication: Admin-only Auth (Supabase Auth)

### Selected technology
- Supabase Auth email/password
- Admin-only protected routes gated by the trusted `app_metadata.role` claim
- Admin account creation is provisioned manually; public sign-up is disabled/out of scope
- No public user sign-in requirements for v1

### Alternatives evaluated
- Clerk
- Auth0
- Custom JWT service
- Anonymous or public admin portal access

### Rationale for rejection
- Clerk: strong product, but the PRD and stack constraints explicitly point to Supabase Auth.
- Auth0: enterprise-grade but not cost-efficient in a zero-cost/startup architecture.
- Custom JWT service: too much operational overhead and additional maintenance burden for a project of this size.
- Public admin access: unacceptable from both product and security perspectives.

### Why this is the right choice
- Fits the project’s serverless architecture and free-tier constraints
- Low setup complexity
- Good relationship with Postgres and RLS policies
- Keeps moderation more secure and operationally consistent

---

## 5) Deployment: Netlify + Supabase

### Selected technology
- Netlify for Next.js hosting, server-side rendering, and deployment previews
- Supabase for Postgres + RLS + Auth

### Alternatives evaluated
- Vercel
- Cloudflare Pages + D1 + Workers
- Self-hosted containers

### Rationale for rejection
- Vercel: a strong Next.js option, but Netlify is the selected hosting provider for this project.
- Cloudflare Pages: viable, but the project will keep hosting and Next.js runtime configuration on Netlify rather than introduce a separate platform choice.
- Self-hosted containers add operational management, which is contrary to minimal overhead goals.

### Why this is the right choice
- Matches the user’s selected deployment provider and the PRD’s supported hosting options
- Supports Next.js hosting and deployment previews
- Low system complexity and strong DX for iteration

---

## 6) Summarization: local model comparison prototype only

### Approved experiment
- Compare Qwen3 4B and Gemma 3 4B locally using the same deterministic prompt and the same existing article `source_excerpt` inputs.
- The prompt requires short, source-grounded summaries, preservation of caveats and quantitative context, and abstention when the excerpt does not support a reliable summary.
- The experiment is offline and non-production: it does not fetch article pages, modify Supabase, change ingestion, or expose generated text on the website.
- Entries without excerpts are skipped. The test set should include full, partial, and missing excerpts so abstention and truncation are evaluated explicitly.

### Decision pending
No model is selected for production. Compare factual fidelity, coverage of the main finding, preservation of limitations, unsupported claims, abstention quality, and local generation time. A later decision is required before adding model execution to the daily GitHub Actions batch or persisting/publishing summaries.

### Initial prototype results
- Both models produced readable, concise digests from the three complete abstracts and a partial excerpt; both skipped the missing-excerpt article.
- Qwen3 4B tended to retain more exact figures and methodological details in this small sample. Gemma 3 4B was often more concise but sometimes generalized findings or dropped specifics.
- Neither model abstained on the partial excerpt. Their outputs stayed broadly within what the visible excerpt supported, but this is not enough evidence to rely on automatic abstention or publish without editorial review.
- On this local machine, substantive requests took roughly 17–50 seconds each after initial model loading. This confirms the experiment is practical locally, not that either model is suitable for GitHub-hosted scheduled ingestion.
- These are five hand-selected examples, not a representative benchmark; no production model is selected from this result.

### Category classifier prototype
- Qwen3 4B classified 9 of 10 hand-selected examples; the missing-excerpt article was skipped.
- The first-pass taxonomy covers New models, Research, Agents, Developer tools, Open source, Infrastructure, Security and safety, Policy and regulation, and Industry.
- A primary category plus up to two secondary categories is supported by the prototype schema.
- The initial sample exposed a taxonomy ambiguity: a technical flowchart paper was labeled Agents rather than Research. Category rules and representative examples require review before scale processing.
- The prototype is terminal-only and never writes to Supabase or publishes classifications.
- The backlog runner was later authorized to update category fields only. An initial one-request-per-article run took around three hours and classified 365 records before stopping; the remaining backlog must not be resumed with that implementation.
- The first optimized benchmark using batches of eight timed out on all three requests after 180 seconds; it made no database writes. Investigation found the response schema incorrectly required an `id` property that was not defined, causing malformed/incomplete structured output. The runner now defaults to two entries per request, caps batch size at four, omits free-text explanations, truncates long excerpts to 1,200 characters with a review flag, and defaults to read-only dry-run. Malformed batches are recursively split, with one additional retry for a malformed single-article response; live writes require explicit `--apply`, and unbounded updates require explicit `--apply-all`.
- On a read-only sample of four real uncategorized entries, batch size two classified three entries and skipped one missing excerpt in 51 seconds. A batch of four took 114 seconds, so two is the faster tested size on this machine.
- The final sample assigned plausible primary labels to a research item, a company partnership, and a model release. This is a tiny sample; Qwen's reported confidence was 0.95 for all three and should not be treated as calibrated. Long excerpts are flagged for review.
- At the measured batch-two rate, classifying the remaining 4,361 eligible rows is estimated at about 20.5 hours of local inference. No new category writes were made during these benchmarks. Do not start the full run until the user chooses whether that runtime is acceptable or wants a smaller model benchmark.
- A Qwen3 1.7B read-only run on the same three articles took about 34 seconds versus about 51 seconds with 4B, but matched only one of the three primary labels. It reported confidence 1.0 even on the two disagreements. The speed gain is not enough to justify the observed inconsistency; its confidence should not be trusted as calibrated.
- With explicit approval, 4,310 uncategorized pending articles older than seven days were soft-deleted; 360 old pending categorized articles and all five categorized published/rejected records were retained. No recent records were changed by the cleanup.
- Daily Qwen3 4B classification is configured in the GitHub Actions workflow for articles from the last seven days. It remains gated off until a manual Actions dry-run validates model download and runtime; enabling writes requires the repository variable `ENABLE_DAILY_CLASSIFICATION=true`.
- A local read-only seven-day dry run processed six entries (five with excerpts, one skipped) in about 132 seconds. The workflow variable was not enabled.
- After push, the GitHub Actions `category-dry-run` succeeded: all six sample entries classified in about 112 seconds of inference; full job time including setup/model download was 4m18s. No database rows were changed.
- A fresh read-only count found 223 uncategorized pending records within the seven-day classification window. The test classifications include at least one likely taxonomy error (a research paper labeled New models), so daily writes remain disabled pending category-rule calibration and a bounded catch-up plan.
- The classifier now includes `source_name` and `feed_kind`, and deterministically sets `arxiv` and `hugging_face` entries to primary Research. A read-only rerun of the same six examples corrected Program2Video, OSCP, and the robot-behavior paper to Research; the company partnership remained Industry.
- The first GitHub Actions dry-run after that change fetched six entries and classified five, with no database writes. One malformed singleton response returned index `1` for the only entry and caused the run to fail; add a bounded singleton retry and rerun before considering any write enablement.

### Alternatives evaluated
- No summaries: remains the production behavior and avoids hallucination and maintenance risk.
- Hosted LLM API: deferred because it adds recurring cost, a provider dependency, and secret management.
- Local Qwen3 4B versus Gemma 3 4B: approved only as a bounded quality/runtime experiment; both require local model downloads and are not assumed to fit the GitHub Actions time/resource budget.
- Fetching full article pages: excluded from this prototype because feed descriptions are inconsistent and robust article extraction would add another reliability and scope concern.

---

## Outcome

The selected architecture deliberately favors simplicity, speed, and low cost over feature breadth. It aligns with the project’s editorial, admin-heavy, low-ops character. The local model comparison is an isolated experiment; production remains summary-free until its quality and operational trade-offs are reviewed and explicitly approved.
