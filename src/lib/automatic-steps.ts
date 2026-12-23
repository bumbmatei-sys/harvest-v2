/** U07: the fixed internal steps. They only make a task or a draft inside the ministry; nothing is sent, paid, published or re-roled. */
export const automaticSteps = ["followup_task", "project_report"] as const;
export type AutomaticStep = typeof automaticSteps[number];
export type AutomaticRun = { id: string; step: AutomaticStep; ranAt: string; /** What was made; null when it has since been removed. */ record: { title: string; href: string } | null };
export type AutomaticState = { steps: { step: AutomaticStep; enabled: boolean }[]; runs: AutomaticRun[] };
