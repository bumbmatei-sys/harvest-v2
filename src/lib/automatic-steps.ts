/** U07: the fixed internal steps. They only make a task or a draft inside the ministry; nothing is sent, paid, published or re-roled. */
export const automaticSteps = ["followup_task", "thanks_task", "project_report"] as const;
export type AutomaticStep = typeof automaticSteps[number];
export type AutomaticRun = { id: string; step: AutomaticStep; ranAt: string; /** What it was about (the project, or the person of the task), only for someone who may read that. */ about: string | null; /** Where the record is; null when it has since been removed. */ record: { href: string } | null };
export type AutomaticState = { /** The ministry's time zone: the history is read on its clock. */ timeZone: string; steps: { step: AutomaticStep; enabled: boolean }[]; runs: AutomaticRun[] };
