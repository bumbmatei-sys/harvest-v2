import { z } from "zod";
import { homeBlockIds, homeGroupIds, maxFavorites, maxQuickActions, quickActionIds } from "./home-layout";
import { ministryAppIds } from "./phone-apps";

// What the Home layout routes accept. Apart from home-layout.ts so a page that only draws the Home does not download the validation library.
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
}).strict().refine((input) => Object.values(input).some((value) => value !== undefined));
