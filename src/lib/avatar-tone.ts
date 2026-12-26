/** One of the four phone avatar gradients (`--hv-avatar-1..4`), picked from a stable id so a person keeps their colour in every list. */
export const avatarTone = (id: string) => 1 + ([...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4);
