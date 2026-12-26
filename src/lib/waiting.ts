/** The "Waiting" list: everything this ministry asked that nobody has answered yet. */
export const waitingKinds = ["serving", "invitation", "question", "referral", "team"] as const;
export type WaitingKind = (typeof waitingKinds)[number];
export type WaitingRow = {
  id: string; kind: WaitingKind;
  /** Null when the reader may not be told who. */ name: string | null;
  /** What was asked: a team, a role, the thing offered. Empty when the kind says it all. */ about: string;
  since: string;
  /** The thing itself, where it can be withdrawn or followed. */ href: string;
};
export const parseWaitingKind = (value: unknown): WaitingKind | undefined => waitingKinds.find((kind) => kind === value);
