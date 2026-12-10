import {
  classifyBatchWithFallback,
  type Classification,
  type ClassificationArticle,
} from "./category-classifier.ts";

type BacklogEntry = ClassificationArticle & {
  status: "pending" | "published" | "rejected";
};

type Options = {
  limit: number | null;
  batchSize: number;
  apply: boolean;
  applyAll: boolean;
  model: "qwen3:4b" | "qwen3:1.7b";
  ids: string[] | null;
  publishedWithinDays: number | null;
};

const pageSize = 100;
const updateConcurrency = 10;
const defaultBatchSize = 2;

function parseOptions(args: string[]): Options {
  const options: Options = {
    limit: null,
    batchSize: defaultBatchSize,
    apply: false,
    applyAll: false,
    model: "qwen3:4b",
    ids: null,
    publishedWithinDays: null,
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--apply") {
      options.apply = true;
    } else if (arg === "--apply-all") {
      options.apply = true;
      options.applyAll = true;
    } else if (arg === "--model") {
      const value = args[index + 1];
      if (value !== "qwen3:4b" && value !== "qwen3:1.7b") {
        throw new Error("--model must be qwen3:4b or qwen3:1.7b.");
      }
      options.model = value;
      index += 1;
    } else if (arg === "--ids") {
      const value = args[index + 1];
      const ids = value?.split(",").map((id) => id.trim());
      if (
        !ids ||
        ids.length === 0 ||
        ids.length > 20 ||
        ids.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) ||
        new Set(ids).size !== ids.length
      ) {
        throw new Error("--ids requires up to 20 unique comma-separated UUIDs.");
      }
      options.ids = ids;
      index += 1;
    } else if (arg === "--published-within-days") {
      const value = Number(args[index + 1]);
      if (!Number.isInteger(value) || value <= 0 || value > 30) {
        throw new Error("--published-within-days must be an integer from 1 to 30.");
      }
      options.publishedWithinDays = value;
      index += 1;
    } else if (arg === "--limit" || arg === "--batch-size") {
      const value = Number(args[index + 1]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${arg} requires a positive integer.`);
      }
      if (arg === "--limit") options.limit = value;
      else if (value > 4) throw new Error("--batch-size must not exceed 4.");
      else options.batchSize = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (
    options.applyAll &&
    (options.limit !== null ||
      options.ids !== null ||
      options.publishedWithinDays !== null)
  ) {
    throw new Error("--apply-all cannot be combined with bounded selection options.");
  }
  if (options.applyAll && options.ids !== null) {
    throw new Error("--apply-all cannot be combined with --ids.");
  }
  if (options.ids !== null && options.limit !== null) {
    throw new Error("--ids cannot be combined with --limit.");
  }
  if (options.ids !== null && options.publishedWithinDays !== null) {
    throw new Error("--ids cannot be combined with --published-within-days.");
  }
  if (
    options.limit === null &&
    options.ids === null &&
    options.publishedWithinDays === null &&
    !options.applyAll
  ) {
    throw new Error(
      "Specify --limit/--ids/--published-within-days for a bounded run or --apply-all explicitly.",
    );
  }
  return options;
}

function requireConfiguration(): {
  supabaseUrl: string;
  serviceRoleKey: string;
} {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.",
    );
  }
  const url = new URL(supabaseUrl);
  if (url.protocol !== "https:" && url.hostname !== "127.0.0.1") {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL must use HTTPS.");
  }
  return { supabaseUrl: url.origin, serviceRoleKey };
}

async function supabaseRequest(
  path: string,
  method: "GET" | "PATCH",
  body?: unknown,
): Promise<unknown> {
  const { supabaseUrl, serviceRoleKey } = requireConfiguration();
  const response = await fetch(new URL(`/rest/v1/${path}`, supabaseUrl), {
    method,
    headers: {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(
      `Supabase ${method} ${path} failed (${response.status}): ${await response.text()}`,
    );
  }
  return method === "GET" ? response.json() : undefined;
}

async function fetchPage(
  offset: number,
  limit: number,
  publishedWithinDays: number | null,
): Promise<BacklogEntry[]> {
  const params = new URLSearchParams({
    select: "id,title,source_name,feed_kind,source_excerpt,status",
    deleted_at: "is.null",
    primary_category: "is.null",
    category_needs_review: "eq.false",
    order: "published_at.desc.nullslast,created_at.desc",
    limit: String(Math.min(pageSize, limit)),
    offset: String(offset),
  });
  if (publishedWithinDays !== null) {
    params.set(
      "published_at",
      `gte.${new Date(Date.now() - publishedWithinDays * 24 * 60 * 60 * 1000).toISOString()}`,
    );
  }
  const data = await supabaseRequest(`entries?${params}`, "GET");
  if (!Array.isArray(data)) {
    throw new Error("Supabase returned an invalid entries response.");
  }
  return data as BacklogEntry[];
}

async function fetchEntries(
  limit: number | null,
  ids: string[] | null,
  publishedWithinDays: number | null,
): Promise<BacklogEntry[]> {
  if (ids) {
    const path = new URLSearchParams({
      select: "id,title,source_name,feed_kind,source_excerpt,status",
      id: `in.(${ids.join(",")})`,
      deleted_at: "is.null",
      primary_category: "is.null",
      category_needs_review: "eq.false",
    });
    const data = await supabaseRequest(`entries?${path}`, "GET");
    if (!Array.isArray(data)) {
      throw new Error("Supabase returned an invalid entries response.");
    }
    const entries = data as BacklogEntry[];
    const returnedIds = new Set(entries.map(({ id }) => id));
    const missingIds = ids.filter((id) => !returnedIds.has(id));
    if (missingIds.length > 0) {
      throw new Error(`Requested entries are unavailable: ${missingIds.join(", ")}.`);
    }
    return entries;
  }

  const entries: BacklogEntry[] = [];
  let offset = 0;
  while (limit === null || entries.length < limit) {
    const remaining = limit === null ? pageSize : limit - entries.length;
    const page = await fetchPage(offset, remaining, publishedWithinDays);
    entries.push(...page);
    if (limit !== null && entries.length >= limit) {
      break;
    }
    if (page.length < Math.min(pageSize, remaining)) {
      break;
    }
    offset += page.length;
  }
  return entries;
}

async function updateEntry(
  entryId: string,
  classification: Classification | null,
): Promise<void> {
  const body = {
    primary_category: classification?.primary ?? null,
    secondary_categories: classification?.secondary ?? [],
    category_confidence: classification?.confidence ?? null,
    category_needs_review: classification?.needsReview ?? true,
    category_classified_at:
      classification === null ? null : new Date().toISOString(),
  };
  await supabaseRequest(
    `entries?id=eq.${encodeURIComponent(entryId)}&primary_category=is.null`,
    "PATCH",
    body,
  );
}

async function writeBatch(
  entries: BacklogEntry[],
  classifications: Map<string, Classification>,
): Promise<void> {
  for (
    let start = 0;
    start < entries.length;
    start += updateConcurrency
  ) {
    await Promise.all(
      entries.slice(start, start + updateConcurrency).map(async (entry) => {
        const classification = classifications.get(entry.id);
        if (!classification) {
          throw new Error(`No classification returned for ${entry.id}.`);
        }
        await updateEntry(entry.id, classification);
      }),
    );
  }
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const entries = await fetchEntries(
    options.limit,
    options.ids,
    options.publishedWithinDays,
  );
  const withExcerpt = entries.filter((entry) => entry.source_excerpt?.trim());
  const missingExcerpt = entries.length - withExcerpt.length;
  const results: Array<{
    id: string;
    title: string;
    classification: Classification;
    elapsedMs: number;
    excerptTruncated: boolean;
  }> = [];
  let failed = 0;
  const startedAt = performance.now();

  console.log(
    `${options.apply ? "APPLY" : "DRY RUN"}: ${entries.length} uncategorized entries; ${withExcerpt.length} with excerpts; ${missingExcerpt} without excerpts; batch size ${options.batchSize}; model ${options.model}.`,
  );

  for (let start = 0; start < withExcerpt.length; start += options.batchSize) {
    const batch = withExcerpt.slice(start, start + options.batchSize);
    const batchNumber = Math.floor(start / options.batchSize) + 1;
    const batchCount = Math.ceil(withExcerpt.length / options.batchSize);
    const outcome = await classifyBatchWithFallback(batch, {
      model: options.model,
    });
    const byId = new Map(batch.map((entry) => [entry.id, entry]));
    const classifications = new Map(
      outcome.classified.map(({ id, classification }) => [id, classification]),
    );
    const successfulEntries: BacklogEntry[] = [];
    for (const result of outcome.classified) {
      const entry = byId.get(result.id);
      if (!entry) {
        throw new Error(`Unknown classified article ${result.id}.`);
      }
      successfulEntries.push(entry);
    }
    if (options.apply && outcome.classified.length > 0) {
      await writeBatch(successfulEntries, classifications);
    }
    for (const result of outcome.classified) {
      const entry = byId.get(result.id);
      if (!entry) {
        throw new Error(`Unknown classified article ${result.id}.`);
      }
      results.push({
        id: result.id,
        title: entry.title,
        classification: result.classification,
        elapsedMs: result.elapsedMs,
        excerptTruncated: result.excerptTruncated,
      });
    }
    for (const { id, error } of outcome.failures) {
      failed += 1;
      console.error(
        `[${batchNumber}/${batchCount}] ${id} failed: ${error.message}`,
      );
    }
    console.error(
      `[${batchNumber}/${batchCount}] ${outcome.classified.length}/${batch.length} classified${options.apply ? " and saved" : ""}`,
    );
  }

  if (options.apply) {
    for (const entry of entries.filter((item) => !item.source_excerpt?.trim())) {
      try {
        await updateEntry(entry.id, null);
      } catch (error) {
        failed += 1;
        console.error(
          `Entry ${entry.id} could not be flagged for review: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  const elapsedMs = Math.round(performance.now() - startedAt);
  const averageWallMsPerArticle =
    results.length === 0
      ? null
      : Math.round(elapsedMs / results.length);
  console.log(
    JSON.stringify(
      {
        mode: options.apply ? "apply" : "dry-run",
        model: options.model,
        batchSize: options.batchSize,
        fetched: entries.length,
        classified: results.length,
        skippedMissingExcerpt: missingExcerpt,
        failed,
        elapsedMs,
        averageWallMsPerArticle,
        results: options.apply ? undefined : results,
      },
      null,
      2,
    ),
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(
    `Category backlog failed: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exitCode = 1;
});
