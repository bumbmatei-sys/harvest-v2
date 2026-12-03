-- Themes from Harvest Mobile (founder decision, 3 Dec 2026): Original plus the 12 Harvest Mobile themes are the full list.
-- The dropped themes (harvest, studio) move to Original, the new default. Patch-style: only the brand theme constraint and default change.
-- Number 0176 follows the highest number held by an open PR when this was written (0175); it will be renumbered at merge if needed.
ALTER TABLE "workspaces" DROP CONSTRAINT "workspace_brand_theme";--> statement-breakpoint
-- The table forces row level security, so the owner lifts it for this one update (as 0168 does) and restores it.
DO $$
BEGIN
  ALTER TABLE public.workspaces NO FORCE ROW LEVEL SECURITY;
  UPDATE public.workspaces SET brand_theme = 'original' WHERE brand_theme IN ('harvest', 'studio');
  ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
END $$;--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "brand_theme" SET DEFAULT 'original';--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspace_brand_theme" CHECK ("workspaces"."brand_theme" in ('original', 'claude', 'sage-garden', 'amber-slate', 'supabase', 'indigo-mono', 'amber-hearth', 'darkmatter', 'meridian-blue', 'discord-linen', 'honey-glow', 'honey-glow-gold', 'taranom-emerald-gold'));
