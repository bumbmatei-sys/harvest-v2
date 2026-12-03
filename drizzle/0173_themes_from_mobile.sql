-- Themes from Harvest Mobile (founder decision, 3 Dec 2026): Original plus the 12 Harvest Mobile themes are the full list.
-- The dropped themes (harvest, studio) move to Original, the new default. Three source themes carry Harvest names (claude → terracotta,
-- supabase → emerald, discord-linen → linen); those ids were never accepted before, but are mapped too. Patch-style: only the brand theme constraint and default change.
-- Number 0173 is the next free number after main's last journal entry (0172) when this was written; open PRs also hold 0173 to 0175, so renumber at merge if one of them lands first.
ALTER TABLE "workspaces" DROP CONSTRAINT "workspace_brand_theme";--> statement-breakpoint
-- The table forces row level security, so the owner lifts it for this one update (as 0168 does) and restores it.
DO $$
BEGIN
  ALTER TABLE public.workspaces NO FORCE ROW LEVEL SECURITY;
  UPDATE public.workspaces SET brand_theme = CASE brand_theme WHEN 'claude' THEN 'terracotta' WHEN 'supabase' THEN 'emerald' WHEN 'discord-linen' THEN 'linen' ELSE 'original' END
    WHERE brand_theme IN ('harvest', 'studio', 'claude', 'supabase', 'discord-linen');
  ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
END $$;--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "brand_theme" SET DEFAULT 'original';--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspace_brand_theme" CHECK ("workspaces"."brand_theme" in ('original', 'terracotta', 'sage-garden', 'amber-slate', 'emerald', 'indigo-mono', 'amber-hearth', 'darkmatter', 'meridian-blue', 'linen', 'honey-glow', 'honey-glow-gold', 'taranom-emerald-gold'));
