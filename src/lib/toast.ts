import { toast } from "sonner";

/**
 * Harvest toast helper. The only place application code reaches the toast library, so copy, kinds and the optional action stay uniform.
 * Callers pass text from the message catalogue (`useTranslations`); the source guard rejects raw string literals here.
 * Use for confirmations that follow an action. An error that must stay visible beside a form field keeps its inline alert as well.
 */
export type ToastAction = { label: string; onClick: () => void; /** The toast stays after a press: what it says is still true. */ stays?: boolean };
export type ToastOptions = {
  /** Second line, for example what was changed. */
  description?: string;
  /** Optional single action, for example Undo. The toast closes when it is used. */
  action?: ToastAction;
  /** Reusing an id replaces the toast instead of stacking a duplicate. */
  id?: string | number;
  /** Milliseconds; defaults to the outlet's duration. A failure with an action ignores it and stays until used or closed. */
  duration?: number;
};
export type ToastKind = "success" | "error" | "info";

// A toast that is closing removes, a moment later, whatever carries its id. So an id that was closed is shown again under a new one inside (two showings
// of an id that is still standing stay one line). Without this, a retry that failed at once took its own new line down and failed in silence.
type Showing = { round: number; closed: boolean };
const showings = new Map<string | number, Showing>();
const inside = (id: string | number, { round }: Showing) => round ? `${id}~${round}` : id;
// The failures still standing that offer an action, with the page each was raised on: its action makes sense only there.
const ofPage = new Map<string | number, string>();

// A phone draws one message at a time, so a message's time must run only while it can be read: while a failure stands, what comes after it waits.
// Failures go first and each has its turn; of the plain confirmations only the newest is kept. One with an action (Undo) is never dropped for a newer
// plain one: it is the way back.
type Waiting = { kind: ToastKind; title: string; options: ToastOptions };
const waiting: Waiting[] = [];
/** The failure on a phone's screen: `key` is the caller's id (else the toast's own), `shown` the toast. */
let standing: { key: string | number; shown: string | number } | undefined;
/** The confirmation on a phone's screen, so a failure can take its place. */
let covered: string | number | undefined;
const onPhone = () => typeof window !== "undefined" && window.matchMedia?.("(max-width: 600px)").matches === true;

function wait(next: Waiting) {
  const { id } = next.options;
  const plain = (item: Waiting) => item.kind !== "error" && !item.options.action;
  if (plain(next) && waiting.some((other) => other.kind !== "error" && other.options.action && (id === undefined || other.options.id !== id))) return;
  const older = waiting.findIndex((other) => (id !== undefined && other.options.id === id) || (next.kind !== "error" && plain(other)));
  if (older >= 0) waiting.splice(older, 1);
  const after = next.kind === "error" ? waiting.findIndex((other) => other.kind !== "error") : -1;
  waiting.splice(after < 0 ? waiting.length : after, 0, next);
}

/** The standing failure is gone (its time ran out, or it was closed or used): what waited has its turn, up to the next failure. */
function release(key: string | number) {
  if (standing?.key !== key) return;
  standing = undefined;
  while (!standing && waiting.length) {
    const next = waiting.shift()!;
    show(next.kind, next.title, next.options);
  }
}

function show(kind: ToastKind, title: string, options: ToastOptions = {}): string | number {
  const { action, id, ...rest } = options;
  const phone = onPhone(), holds = phone && kind === "error";
  if (phone && standing && (id === undefined || standing.key !== id)) {
    wait({ kind, title, options });
    return id ?? title;
  }
  // A failure takes the place of a confirmation still on screen.
  if (holds && covered !== undefined) toast.dismiss(covered);
  let showing = id === undefined ? undefined : showings.get(id) ?? { round: 0, closed: false };
  if (showing?.closed) showing = { round: showing.round + 1, closed: false };
  if (id !== undefined && showing) showings.set(id, showing);
  let key = id;
  const closed = () => {
    if (showing) showing.closed = true;
    if (key !== undefined) release(key);
  };
  const shown = toast[kind](title, {
    ...rest,
    // A failure that offers a way out (Try again, Undo, Fix) stays until it is used or closed.
    ...(kind === "error" && action ? { duration: Infinity } : {}),
    ...(id !== undefined && showing ? { id: inside(id, showing) } : {}),
    ...(showing || holds ? { onDismiss: closed, onAutoClose: closed } : {}),
    // Closed before the action runs: the toast leaves on this press, whatever the action shows. One that stays keeps its place.
    ...(action ? { action: { label: action.label, onClick: (event: { preventDefault: () => void }) => { if (action.stays) event.preventDefault(); else closed(); action.onClick(); } } } : {}),
  });
  if (kind === "error" && action && typeof window !== "undefined") ofPage.set(shown, window.location.pathname);
  key ??= shown;
  if (holds) standing = { key, shown };
  covered = phone && !holds ? shown : undefined;
  return shown;
}

/** The screen moved to `path`: a failure that offered an action on another page leaves with it. */
function leftPage(path: string) {
  for (let at = waiting.length - 1; at >= 0; at--) if (waiting[at]!.kind === "error" && waiting[at]!.options.action) waiting.splice(at, 1);
  for (const [shown, from] of ofPage) {
    if (from === path) continue;
    ofPage.delete(shown);
    toast.dismiss(shown);
    if (standing?.shown === shown) release(standing.key);
  }
}

function dismiss(id?: string | number) {
  if (id === undefined) {
    waiting.length = 0;
    standing = undefined;
    for (const showing of showings.values()) showing.closed = true;
    return toast.dismiss(id);
  }
  for (let at = waiting.length - 1; at >= 0; at--) if (waiting[at]!.options.id === id) waiting.splice(at, 1);
  const showing = showings.get(id);
  if (showing) showing.closed = true;
  const gone = toast.dismiss(showing ? inside(id, showing) : id);
  release(id);
  return gone;
}

export const notify = {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  dismiss,
  leftPage,
};
