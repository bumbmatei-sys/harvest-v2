import { emptyDestination, type ComposerState, type ThreadPart } from "./composer-state";
import type { SocialPlatform } from "./platforms";

// Undo never touches uploads: a picture added or taken off outside the undone step stays with the post it was added to, also when undoing moves
// that post somewhere else.

/** What Undo and Redo restore. */
export type Written = Pick<ComposerState, "content" | "thread" | "media" | "destinations" | "shared">;

/** The posts of one version (null: the shared one), each with its text and pictures. A network without its own picks shows the shared ones. */
function posts(state: Written, platform: SocialPlatform | null): { text: string; media: string[] }[] {
  const later = (thread: readonly ThreadPart[]) => thread.map((part) => ({ text: part.text, media: part.media ?? [] }));
  if (platform === null) return [{ text: state.content, media: state.media }, ...later(state.thread)];
  const own = state.destinations[platform];
  return [{ text: own?.content ?? "", media: own?.mediaKeys ?? state.media }, ...later(own?.thread ?? [])];
}
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((key, index) => key === b[index]);

/**
 * `before` is what the undone step goes back to, `after` what that step had made, `current` what is there now. Whatever differs between `after`
 * and `current` happened outside the history (pictures), and is applied to the same post in `before`.
 */
export function carryPictures(before: Written, after: Written, current: Written): Written {
  let result = before;
  const platforms: (SocialPlatform | null)[] = [null, ...new Set([...Object.keys(before.destinations), ...Object.keys(current.destinations)] as SocialPlatform[])];
  for (const platform of platforms) {
    const made = posts(after, platform), now = posts(current, platform), back = posts(before, platform);
    // A network whose first post follows the shared pictures keeps following them: only its own list there, or its own later posts, are carried.
    const follows = platform !== null && current.destinations[platform]?.mediaKeys == null && after.destinations[platform]?.mediaKeys == null;
    made.forEach((post, index) => {
      if (follows && index === 0) return;
      const held = now[index]?.media;
      if (!held) return;
      const added = held.filter((key) => !post.media.includes(key)), removed = post.media.filter((key) => !held.includes(key));
      if (!added.length && !removed.length) return;
      const twin = back.findIndex((entry) => entry.text === post.text && same(entry.media, post.media));
      const named = twin >= 0 ? twin : back.findIndex((entry) => entry.text === post.text);
      const at = named >= 0 ? named : Math.min(index, back.length - 1);
      const media = [...back[at].media.filter((key) => !removed.includes(key)), ...added.filter((key) => !back[at].media.includes(key))];
      back[at] = { ...back[at], media };
      const part = (thread: readonly ThreadPart[]) => thread.map((entry, place) => place === at - 1 ? { ...entry, media } : entry);
      if (platform === null) result = at === 0 ? { ...result, media } : { ...result, thread: part(result.thread) };
      else {
        const own = result.destinations[platform] ?? emptyDestination();
        result = { ...result, destinations: { ...result.destinations, [platform]: at === 0 ? { ...own, mediaKeys: media } : { ...own, thread: part(own.thread) } } };
      }
    });
  }
  return result;
}
