import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyBatch,
  classifyBatchWithFallback,
  ClassificationFormatError,
  parseBatchClassification,
  type ClassificationArticle,
} from "./category-classifier.ts";

test("parses a complete batch and flags truncated excerpts for review", () => {
  const parsed = parseBatchClassification(
    JSON.stringify({
      classifications: [
        {
          index: 0,
          primary: "Research",
          secondary: ["Agents"],
          confidence: 0.91,
          needsReview: false,
        },
        {
          index: 1,
          primary: "New models",
          secondary: [],
          confidence: 0.88,
          needsReview: false,
        },
      ],
    }),
    ["paper", "release"],
    new Set([0]),
  );

  assert.equal(parsed.get("paper")?.needsReview, true);
  assert.equal(parsed.get("release")?.needsReview, false);
});

test("classifies a group in one compact structured Ollama request", async () => {
  let requestCount = 0;
  const result = await classifyBatch(
    [
      {
        id: "one",
        title: "Paper",
        source_name: "arXiv cs.AI",
        feed_kind: "arxiv",
        source_excerpt: "A technical study.",
      },
      {
        id: "two",
        title: "Tool",
        source_name: "OpenAI",
        feed_kind: "rss",
        source_excerpt: "A developer API.",
      },
    ],
    {
      fetcher: async (_input, init) => {
        requestCount += 1;
        const request = JSON.parse(String(init?.body)) as {
          prompt: string;
          think: boolean;
          options: { num_predict: number };
        };
        assert.equal(request.think, false);
        assert.equal(request.options.num_predict, 128);
        assert.match(request.prompt, /"index": 0/);
        assert.match(request.prompt, /"index": 1/);
        assert.match(request.prompt, /"feed_kind": "arxiv"/);
        assert.match(request.prompt, /"feed_kind": "rss"/);
        return Response.json({
          response: JSON.stringify({
            classifications: [
              {
                index: 0,
                primary: "New models",
                secondary: [],
                confidence: 0.9,
                needsReview: false,
              },
              {
                index: 1,
                primary: "Developer tools",
                secondary: [],
                confidence: 0.88,
                needsReview: false,
              },
            ],
          }),
        });
      },
    },
  );

  assert.equal(requestCount, 1);
  assert.deepEqual(
    result.map(({ id, classification }) => [
      id,
      classification.primary,
      classification.needsReview,
    ]),
    [
      ["one", "Research", false],
      ["two", "Developer tools", false],
    ],
  );
});

test("splits malformed batches into smaller requests without losing valid entries", async () => {
  let requestCount = 0;
  const outcome = await classifyBatchWithFallback(
    [
      {
        id: "one",
        title: "Paper",
        source_name: "arXiv cs.AI",
        feed_kind: "arxiv",
        source_excerpt: "A technical study.",
      },
      {
        id: "two",
        title: "Tool",
        source_name: "OpenAI",
        feed_kind: "rss",
        source_excerpt: "A developer API.",
      },
    ],
    {},
    async (articles) => {
      requestCount += 1;
      if (articles.length > 1) {
        throw new ClassificationFormatError("The model omitted a result.");
      }
      return articles.map((article) => ({
        id: article.id,
        classification: {
          primary: "Research" as const,
          secondary: [],
          confidence: 0.9,
          needsReview: false,
        },
        elapsedMs: 100,
        excerptTruncated: false,
      }));
    },
  );

  assert.equal(requestCount, 3);
  assert.deepEqual(
    outcome.classified.map(({ id }) => id),
    ["one", "two"],
  );
  assert.equal(outcome.failures.length, 0);
});

test("retries a malformed single-article response once", async () => {
  let requestCount = 0;
  const article: ClassificationArticle = {
    id: "one",
    title: "Paper",
    source_name: "arXiv cs.AI",
    feed_kind: "arxiv",
    source_excerpt: "A technical study.",
  };
  const outcome = await classifyBatchWithFallback(
    [article],
    {},
    async () => {
      requestCount += 1;
      if (requestCount === 1) {
        throw new ClassificationFormatError(
          "The model returned an invalid input index.",
        );
      }
      return [
        {
          id: article.id,
          classification: {
            primary: "Research",
            secondary: [],
            confidence: 0.9,
            needsReview: false,
          },
          elapsedMs: 100,
          excerptTruncated: false,
        },
      ];
    },
  );

  assert.equal(requestCount, 2);
  assert.deepEqual(
    outcome.classified.map(({ id }) => id),
    ["one"],
  );
  assert.equal(outcome.failures.length, 0);
});

test("rejects missing, duplicate, and unexpected input indexes", () => {
  const result = (index: number) => ({
    index,
    primary: "Research",
    secondary: [],
    confidence: 0.9,
    needsReview: false,
  });

  assert.throws(
    () =>
      parseBatchClassification(
        JSON.stringify({ classifications: [result(0)] }),
        ["first", "second"],
      ),
    /omitted 1 article/,
  );
  assert.throws(
    () =>
      parseBatchClassification(
        JSON.stringify({ classifications: [result(0), result(0)] }),
        ["first"],
      ),
    /invalid or duplicate input index/,
  );
  assert.throws(
    () =>
      parseBatchClassification(
        JSON.stringify({ classifications: [result(1)] }),
        ["first"],
      ),
    /invalid or duplicate input index/,
  );
});

test("rejects invalid categories, duplicate secondary labels, and bad confidence", () => {
  const invalidCases = [
    { primary: "Unknown" },
    { secondary: ["Agents", "Agents"] },
    { confidence: 1.2 },
  ];

  for (const invalid of invalidCases) {
    const value = {
      index: 0,
      primary: "Research",
      secondary: [],
      confidence: 0.9,
      needsReview: false,
      ...invalid,
    };
    assert.throws(
      () =>
        parseBatchClassification(
          JSON.stringify({ classifications: [value] }),
          ["first"],
        ),
    );
  }
});
