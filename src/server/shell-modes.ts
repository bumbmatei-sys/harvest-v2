// The three-mode menu is the default. The emergency switch restores the single sidebar.
export function shellModesEnabled(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_SHELL_MODES !== "disabled";
}
