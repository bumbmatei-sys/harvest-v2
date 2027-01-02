import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => {
  let at = 0;
  const made = () => vi.fn((_title: string, options?: { id?: string | number }) => options?.id ?? ++at);
  return { toast: { success: made(), error: made(), info: made(), dismiss: vi.fn() } };
});

type Shown = { onAutoClose?: () => void; onDismiss?: () => void };
let toast: typeof import("sonner").toast, notify: typeof import("../../src/lib/toast").notify;
const last = (kind: "success" | "error") => vi.mocked(toast[kind]).mock.lastCall as unknown as [string, Shown];
const shown = () => [...vi.mocked(toast.success).mock.calls, ...vi.mocked(toast.error).mock.calls].length;
/** The message on screen runs out its time. */
const runsOut = (kind: "success" | "error") => last(kind)[1].onAutoClose!();

// A phone draws one message at a time, so a failure's time must run only while it can be read (review of #1247).
describe("the phone's one message", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }), location: { pathname: "/a" } });
    ({ toast } = await import("sonner"));
    ({ notify } = await import("../../src/lib/toast"));
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("holds a Saved back until the failure before it has had its whole time", () => {
    notify.error("Not saved");
    notify.success("Saved");
    expect(toast.success).not.toHaveBeenCalled();
    runsOut("error");
    expect(last("success")[0]).toBe("Saved");
  });
  it("shows two failures one after the other", () => {
    notify.error("First");
    notify.error("Second");
    expect(shown()).toBe(1);
    runsOut("error");
    expect(last("error")[0]).toBe("Second");
  });
  it("keeps only the newest of three Saveds waiting behind a failure, and failures go first", () => {
    notify.error("Not saved");
    notify.success("One");
    notify.success("Two");
    notify.success("Three");
    notify.error("Also not saved");
    expect(shown()).toBe(1);
    runsOut("error");
    expect(last("error")[0]).toBe("Also not saved");
    expect(toast.success).not.toHaveBeenCalled();
    runsOut("error");
    expect(vi.mocked(toast.success).mock.calls.map((call) => call[0])).toEqual(["Three"]);
  });
  it("never drops a waiting Undo for a newer Saved", () => {
    notify.error("Not saved");
    notify.success("Removed", { action: { label: "Undo", onClick: () => {} } });
    notify.success("Saved");
    runsOut("error");
    expect(vi.mocked(toast.success).mock.calls.map((call) => call[0])).toEqual(["Removed"]);
  });
  it("lets a waiting Undo replace a plain Saved, and keeps two Undos", () => {
    notify.error("Not saved");
    notify.success("Saved");
    notify.success("Removed one", { action: { label: "Undo", onClick: () => {} } });
    notify.success("Removed two", { action: { label: "Undo", onClick: () => {} } });
    runsOut("error");
    expect(vi.mocked(toast.success).mock.calls.map((call) => call[0])).toEqual(["Removed one", "Removed two"]);
  });
  it("lets the next one through when the failure is closed, taken back by its screen, or its action is used", () => {
    notify.error("Closed by hand");
    notify.success("After close");
    last("error")[1].onDismiss!();
    expect(last("success")[0]).toBe("After close");
    notify.error("Taken back", { id: "blocked" });
    notify.success("After the screen mended it");
    notify.dismiss("blocked");
    expect(last("success")[0]).toBe("After the screen mended it");
    notify.error("Lost", { action: { label: "Try again", onClick: () => notify.error("Lost again") } });
    (vi.mocked(toast.error).mock.lastCall as unknown as [string, { action: { onClick: () => void } }])[1].action.onClick();
    expect(last("error")[0]).toBe("Lost again");
  });
  it("on a computer shows everything at once", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), location: { pathname: "/a" } });
    notify.error("Not saved");
    notify.success("Saved");
    expect(toast.success).toHaveBeenCalled();
  });
});
