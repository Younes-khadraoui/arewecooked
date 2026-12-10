alter table public.entries
  add column if not exists primary_category text,
  add column if not exists secondary_categories jsonb not null default '[]'::jsonb,
  add column if not exists category_confidence numeric(4, 3),
  add column if not exists category_needs_review boolean not null default false,
  add column if not exists category_classified_at timestamptz;

alter table public.entries
  drop constraint if exists entries_primary_category_valid,
  drop constraint if exists entries_secondary_categories_valid,
  drop constraint if exists entries_category_confidence_valid,
  drop constraint if exists entries_category_consistency_valid;

alter table public.entries
  add constraint entries_primary_category_valid
    check (
      primary_category is null
      or primary_category in (
        'New models',
        'Research',
        'Agents',
        'Developer tools',
        'Open source',
        'Infrastructure',
        'Security and safety',
        'Policy and regulation',
        'Industry'
      )
    ),
  add constraint entries_secondary_categories_valid
    check (
      jsonb_typeof(secondary_categories) = 'array'
      and jsonb_array_length(secondary_categories) <= 2
    ),
  add constraint entries_category_confidence_valid
    check (
      category_confidence is null
      or category_confidence between 0 and 1
    ),
  add constraint entries_category_consistency_valid
    check (
      (primary_category is null and category_confidence is null and category_classified_at is null)
      or (primary_category is not null and category_confidence is not null and category_classified_at is not null)
    );

create index if not exists entries_primary_category_idx
  on public.entries (primary_category)
  where status = 'published' and deleted_at is null;

create index if not exists entries_category_review_idx
  on public.entries (category_needs_review, published_at desc)
  where category_needs_review = true and deleted_at is null;
