/** How many notices Home's Needs attention shows. */
export const HOME_NOTICE_LIMIT = 3;

/**
 * Needs attention without what My work already lists (nothing twice). The repeats are left out before the newest few are taken, so older notices still
 * show when the newest ones are all in My work; the unread number drops by the unread ones left out.
 */
export function homeNotices<T extends { taskId: string | null; unread: boolean }>(items: readonly T[], unread: number, inMyWork: ReadonlySet<string>) {
  const kept = items.filter((item) => !item.taskId || !inMyWork.has(item.taskId));
  const repeated = items.filter((item) => item.unread).length - kept.filter((item) => item.unread).length;
  return { items: kept.slice(0, HOME_NOTICE_LIMIT), unread: Math.max(0, unread - repeated) };
}
