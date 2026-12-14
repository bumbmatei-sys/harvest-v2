import { sharedScope } from "../lib/shared-scope";

type Task = () => Promise<void>;
const queue = sharedScope<Task[]>("page-after-work");

/**
 * Runs `run`, then the work its page queued with `keepAfterPage`, in order, before returning. The Worker's page entry wraps each request in this
 * inside the request's database scope, so that work still has the request's connections; Next's `after()` would run it once the response has
 * ended, when that scope may already be closed (staging, 14 Dec 2026: "Failed query: begin"). A task that fails never fails the request.
 */
export async function withPageAfterWork<T>(run: () => Promise<T>): Promise<T> {
  const tasks: Task[] = [];
  return queue.run(tasks, async () => {
    const result = await run();
    // A task may queue another; each runs once.
    for (let task = tasks.shift(); task; task = tasks.shift()) {
      try { await task(); } catch { /* best effort: the task reports its own failure */ }
    }
    return result;
  });
}

/** Queues `task` for the end of the current Worker page request and returns true; outside one (Node), returns false so the caller uses `after()`. */
export function keepAfterPage(task: Task): boolean {
  const tasks = queue.getStore();
  if (!tasks) return false;
  tasks.push(task);
  return true;
}
