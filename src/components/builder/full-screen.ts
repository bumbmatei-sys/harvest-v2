/** The root of a drawn full screen takes these: below 1024px it is the whole screen (no shell header or dock over it). Kept out of the "use client" file, so a server page can spread it too. */
export const fullScreen = { "data-phone-fullscreen": "", "data-builder-screen": "", "data-tablet-screen": "" } as const;
