export const articleCategories = [
  "New models",
  "Research",
  "Agents",
  "Developer tools",
  "Open source",
  "Infrastructure",
  "Security and safety",
  "Policy and regulation",
  "Industry",
] as const;

export type ArticleCategory = (typeof articleCategories)[number];

export function isArticleCategory(value: string): value is ArticleCategory {
  return articleCategories.some((category) => category === value);
}

export function findArticleCategory(
  value: string,
): ArticleCategory | undefined {
  return isArticleCategory(value) ? value : undefined;
}
