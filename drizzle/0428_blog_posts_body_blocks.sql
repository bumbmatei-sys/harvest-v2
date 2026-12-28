ALTER TABLE "blog_posts" DROP CONSTRAINT "blog_posts_body";--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_body" CHECK (
  jsonb_typeof("blog_posts"."body") = 'object'
  AND pg_column_size("blog_posts"."body") <= 524288
  AND (
    "blog_posts"."body"->>'type' = 'doc'
    OR (
      "blog_posts"."body"->>'kind' = 'harvest-blocks-v1'
      AND jsonb_typeof("blog_posts"."body"->'doc') = 'object'
      AND jsonb_typeof("blog_posts"."body"->'doc'->'blocks') = 'array'
    )
  )
);
