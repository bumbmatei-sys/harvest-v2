import { toast } from "sonner";

/**
 * Harvest toast helper. The only place application code reaches the toast library, so copy, kinds and the optional action stay uniform.
 * Callers pass text from the message catalogue (`useTranslations`); the source guard rejects raw string literals here.
 * Use for confirmations that follow an action. An error that must stay visible beside a form field keeps its inline alert as well.
 */
export type ToastAction = { label: string; onClick: () => void };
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

function show(kind: ToastKind, title: string, options: ToastOptions = {}) {
  const { action, id, ...rest } = options;
  let showing = id === undefined ? undefined : showings.get(id) ?? { round: 0, closed: false };
  if (showing?.closed) showing = { round: showing.round + 1, closed: false };
  if (id !== undefined && showing) showings.set(id, showing);
  const closed = () => { if (showing) showing.closed = true; };
  const shown = toast[kind](title, {
    ...rest,
    // A failure that offers a way out (Try again, Undo, Fix) stays until it is used or closed.
    ...(kind === "error" && action ? { duration: Infinity } : {}), ...(id !== undefined && showing ? { id: inside(id, showing), onDismiss: closed, onAutoClose: closed } : {}),
    // Closed before the action runs: the toast leaves on this press, whatever the action shows.
    ...(action ? { action: { label: action.label, onClick: () => { closed(); action.onClick(); } } } : {}),
  });
  if (kind === "error" && action && typeof window !== "undefined") ofPage.set(shown, window.location.pathname);
  return shown;
}

/** The screen moved to `path`: a failure that offered an action on another page leaves with it. */
function leftPage(path: string) {
  for (const [shown, from] of ofPage) {
    if (from === path) continue;
    ofPage.delete(shown);
    toast.dismiss(shown);
  }
}

function dismiss(id?: string | number) {
  if (id === undefined) { for (const showing of showings.values()) showing.closed = true; return toast.dismiss(id); }
  const showing = showings.get(id);
  if (!showing) return toast.dismiss(id);
  showing.closed = true;
  return toast.dismiss(inside(id, showing));
}

export const notify = {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  dismiss,
  leftPage,
};
