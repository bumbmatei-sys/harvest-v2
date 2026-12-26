import { beforeEach, describe, expect, it, vi } from "vitest";

const shown = vi.hoisted(() => ({ calls: [] as { id?: string | number; action?: { onClick: () => void }; onAutoClose?: () => void }[], dismissed: [] as unknown[] }));
vi.mock("sonner", () => {
  const show = (_: string, options: (typeof shown.calls)[number]) => { shown.calls.push(options); return options.id; };
  return { toast: { success: show, error: show, info: show, dismiss: (id?: unknown) => { shown.dismissed.push(id); } } };
});
import { notify } from "../../src/lib/toast";

const ids = () => shown.calls.map((call) => call.id);
describe("a toast id shown again", () => {
  beforeEach(() => { shown.calls.length = 0; shown.dismissed.length = 0; });

  it("is one line while it stands, and a new one once it was dismissed, however soon", () => {
    notify.error("Not sent", { id: "a" });
    notify.error("Not sent", { id: "a" });
    notify.dismiss("a");
    // At once, inside the closing animation of the line just dismissed.
    notify.error("Not sent", { id: "a" });
    notify.dismiss("a");
    expect(ids()).toEqual(["a", "a", "a~1"]);
    expect(shown.dismissed).toEqual(["a", "a~1"]);
  });

  it("is a new one after its own action or its time closed it", () => {
    const retry = vi.fn(() => notify.error("Not sent", { id: "b", action: { label: "Try again", onClick: retry } }));
    retry();
    shown.calls[0]!.action!.onClick();
    shown.calls[1]!.onAutoClose!();
    notify.error("Not sent", { id: "b" });
    expect(ids()).toEqual(["b", "b~1", "b~2"]);
  });
});
