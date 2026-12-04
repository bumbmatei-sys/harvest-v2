// Phase 0 S6: the assistant view of the side pane stays hidden until the assistant really works (founder standing rule, 19 Nov). Off by default
// everywhere. HARVEST_ASSISTANT_PANEL=enabled is the founder's switch; outside production a browser that carries `harvest-assistant-panel=on`
// sees it (browser tests and review screenshots). `disabled` forces it off anywhere. When on it shows the composer with an honest "not available
// yet" state: there is no model call, no outbound request and no answer of any kind.
export const assistantPanelCookie = "harvest-assistant-panel";
export function assistantPanelEnabled(cookie: string | undefined, env: Record<string, string | undefined> = process.env) {
  if (env.HARVEST_ASSISTANT_PANEL === "disabled") return false;
  if (env.HARVEST_ASSISTANT_PANEL === "enabled") return true;
  return env.NODE_ENV !== "production" && cookie === "on";
}
