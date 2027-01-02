import { LayoutGrid, ListChecks, MessagesSquare, Bell, ChartNoAxesColumn, History, type LucideIcon } from "lucide-react";
import { z } from "zod";
import { drawerTileIds, ministryAppIds, type DrawerTileId, type MinistryAppId } from "./phone-apps";

/**
 * Harvest Mobile M19: the phone Home each person can edit, per ministry. The blocks are the ministry Home's phone sections (prototype order, with
 * Eden 31's quick-action tiles under the communities); the quick actions are the + menu's create kinds (founder default, 11 Dec 2026: the
 * "quick-action bar" is the Home's row of tiles). The database checks the same lists (0236_home_layouts); a unit test keeps them equal.
 */
export const homeBlockIds = ["communities", "quick", "figures", "notifications", "focus", "recent"] as const;
export type HomeBlockId = typeof homeBlockIds[number];
/** The order a person sees before choosing their own (the founder's Home Today, 18 Dec 2026). `homeBlockIds` keeps the database's list and order (drizzle/0236). */
export const defaultBlockOrder: readonly HomeBlockId[] = ["notifications", "focus", "recent", "figures", "communities", "quick"];
export const homeBlockIcons: Record<HomeBlockId, LucideIcon> = {
  communities: MessagesSquare, quick: LayoutGrid, figures: ChartNoAxesColumn, notifications: Bell, focus: ListChecks, recent: History,
};

/** Every + menu create kind (`phoneCreateKinds` in navigation.ts, same order). */
export const quickActionIds = ["task", "document", "upload", "event", "campaign", "person", "organization", "pipeline", "form", "fundraiser", "expense",
  "socialPost", "newsletter", "automation", "article", "linkInBio", "adCampaign", "autoDm", "course", "digitalProduct", "community"] as const;
export type QuickActionId = typeof quickActionIds[number];
/** Two rows of four tiles at most. */
export const maxQuickActions = 8;
/** Tiles shown before a person chooses: one from each of the main areas, then the rest of their + menu, up to four. */
export const defaultQuickActions: readonly QuickActionId[] = ["task", "event", "person", "socialPost"];
const defaultQuickCount = 4;

/** The collapsible groups of the ministry Home (founder's navigation reference, 19 Dec 2026); a collapsed one stays collapsed for this person (0263). */
export const homeGroupIds = ["favorites", "myWork", "activeProjects", "recent", "pinned"] as const;
export type HomeGroupId = typeof homeGroupIds[number];
/** The most apps a person can pin to Home. */
export const maxFavorites = ministryAppIds.length;

/**
 * The person's order of the Home groups. A group missing from the saved order (one added later, or never saved) goes back to its default place,
 * after the group that precedes it by default; an id this app no longer knows is left out.
 */
export function homeGroupOrder(saved: readonly string[] | null): HomeGroupId[] {
  const order = [...new Set(saved ?? [])].filter((id): id is HomeGroupId => (homeGroupIds as readonly string[]).includes(id));
  homeGroupIds.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = homeGroupIds.slice(0, index).reverse().find((earlier) => order.includes(earlier));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  return order;
}

/** The saved layout: `null` fields keep the default (prototype order, nothing hidden, the default tiles, the ministry type's favorites, nothing collapsed). */
export type HomeLayout = { order: HomeBlockId[] | null; hidden: HomeBlockId[]; quick: QuickActionId[] | null; favorites: MinistryAppId[] | null; collapsedGroups: HomeGroupId[];
  /** The Home groups in the person's order (null = default) and the ones they hid (0318). */ groupOrder: HomeGroupId[] | null; hiddenGroups: HomeGroupId[];
  /** The phone drawer's tiles in the person's order (0450; null = the founder's). */ appOrder: DrawerTileId[] | null };
export const defaultHomeLayout: HomeLayout = { order: null, hidden: [], quick: null, favorites: null, collapsedGroups: [], groupOrder: null, hiddenGroups: [], appOrder: null };

const unique = <T,>(values: readonly T[]) => new Set(values).size === values.length;
export const homeLayoutInput = z.object({
  order: z.array(z.enum(homeBlockIds)).length(homeBlockIds.length).refine(unique),
  hidden: z.array(z.enum(homeBlockIds)).max(homeBlockIds.length).refine(unique),
  quick: z.array(z.enum(quickActionIds)).max(maxQuickActions).refine(unique),
  // Optional: a save that leaves them out keeps what is stored (the Home editor and the app grid save different parts).
  favorites: z.array(z.enum(ministryAppIds)).max(maxFavorites).refine(unique).optional(),
  collapsedGroups: z.array(z.enum(homeGroupIds)).max(homeGroupIds.length).refine(unique).optional(),
}).strict();
export type HomeLayoutInput = z.infer<typeof homeLayoutInput>;
/** The app grid saves its pins and the Home its folded groups (PUT .../home-layout/favorites), each leaving the rest of the layout alone. */
export const favoritesInput = z.object({
  favorites: z.array(z.enum(ministryAppIds)).max(maxFavorites).refine(unique).optional(),
  // The Home saves which groups the person folded through the same route; each save keeps what it leaves out.
  collapsedGroups: z.array(z.enum(homeGroupIds)).max(homeGroupIds.length).refine(unique).optional(),
  groupOrder: z.array(z.enum(homeGroupIds)).max(homeGroupIds.length).refine(unique).optional(),
  hiddenGroups: z.array(z.enum(homeGroupIds)).max(homeGroupIds.length).refine(unique).optional(),
  // The drawer's Edit saves the tile order the same way.
  appOrder: z.array(z.enum(drawerTileIds)).max(drawerTileIds.length).refine(unique).optional(),
}).strict().refine((input) => Object.values(input).some((value) => value !== undefined));

/** Block order for this person: their saved order, with any block missing from it in its default place after the saved ones. */
export function homeBlockOrder(layout: HomeLayout, fallback: readonly HomeBlockId[] = defaultBlockOrder): HomeBlockId[] {
  const saved = layout.order ?? [];
  return [...saved, ...fallback.filter((id) => !saved.includes(id))];
}

/** Sorts the page's phone blocks by the person's order. Blocks that are not editable (the page-wide empty state) keep their place at the end. */
export function arrangeHomeBlocks<T extends { id: string }>(blocks: readonly T[], layout: HomeLayout, fallback: readonly HomeBlockId[] = defaultBlockOrder): T[] {
  const order = homeBlockOrder(layout, fallback) as string[];
  const rank = (block: T) => { const index = order.indexOf(block.id); return index === -1 ? order.length : index; };
  return blocks.map((block, index) => ({ block, index })).sort((a, b) => rank(a.block) - rank(b.block) || a.index - b.index).map(({ block }) => block);
}

/**
 * The tiles this person sees: their saved choice limited to what they can create now (a role or a switched-off module can take one away), or, with
 * no saved choice or none left, the defaults they can use topped up from their + menu to four.
 */
export function resolveQuickActions(available: readonly string[], layout: HomeLayout): QuickActionId[] {
  const usable = (id: string): id is QuickActionId => available.includes(id);
  const saved = (layout.quick ?? []).filter(usable);
  if (saved.length) return saved;
  const picked = defaultQuickActions.filter(usable);
  for (const id of available) if (picked.length < defaultQuickCount && usable(id) && !picked.includes(id)) picked.push(id);
  return picked;
}

/** Moves one entry up (-1) or down (+1); unchanged at either end. */
export function moveItem<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (index < 0 || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
