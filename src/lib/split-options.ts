/**
 * Options for a component split off with next/dynamic (Phase 8 speed). With server rendering on and no `loading`, next/dynamic adds no
 * Suspense boundary, so a part that mounts in the browser before its chunk arrives (a picker shown after a click, a window opened early)
 * suspends the nearest boundary above it: the update waits, or a section's loading screen replaces the page. An empty `loading` gives each
 * split part its own boundary: it renders on the server as before, keeps its server HTML while hydrating, and in the browser shows nothing
 * for the moment its code is still arriving, without holding up the rest of the screen.
 */
export const splitOptions = { loading: () => null };
