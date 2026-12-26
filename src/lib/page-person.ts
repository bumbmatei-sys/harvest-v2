/**
 * Whose page this is, sent with its requests (docs/plans/lost-words.md). Where another account has signed in in the same browser meanwhile, the server
 * answers as if nobody had: words written by one person are never saved in another's name.
 */
export const pagePersonHeader = "x-harvest-person";

/** The session, unless the request says it comes from someone else's page. */
export const onlyForItsPage = <T extends { user: { id: string } } | null>(session: T, headers: Headers | undefined): T | null => {
  const expected = headers?.get(pagePersonHeader);
  return expected && session && session.user.id !== expected ? null : session;
};
