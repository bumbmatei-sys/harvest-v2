import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";

const seen = vi.hoisted(() => ({ props: null as null | { onCreate: (name: string) => Promise<string | null>; createLabel: (name: string) => string; onSelect: (item: { id: string; label: string }) => void; exclude: string[] } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../../src/components/crm/record-picker", () => ({ RecordPicker: (props: NonNullable<typeof seen.props>) => { seen.props = props; return null; } }));
const { PersonField, PersonPicker } = await import("../../src/components/crm/person-field");

const render = (element: ReactElement) => renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, children: element }));
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const picker = (onChange = vi.fn()) => { render(h(PersonPicker, { tenantId: "t1", value: null, onChange, trigger: null })); return { onChange, ...seen.props! }; };
const fetcher = vi.fn<typeof fetch>();
beforeEach(() => { fetcher.mockReset(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the person field of the giving forms", () => {
  it("creates a typed person and chooses them", async () => {
    fetcher.mockResolvedValue(answer(200, { id: "p1" }));
    const { onChange, onCreate, createLabel } = picker();
    expect(createLabel("Ana Popescu")).toBe("Create person “Ana Popescu”");
    expect(await onCreate("  Ana Popescu ")).toBeNull();
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ id: "p1", label: "Ana Popescu" });
    const [path, init] = fetcher.mock.calls[0]!;
    expect(path).toBe("/api/workspaces/t1/contacts");
    expect(JSON.parse(String(init!.body))).toEqual({ name: "Ana Popescu" });
  });

  it("sends the same key again after a lost answer, and another key for another name", async () => {
    fetcher.mockResolvedValue(answer(503, {}));
    const { onChange, onCreate } = picker();
    expect(await onCreate("Ana")).toBe(messages.SaveAnswer.maybeSavedSafe);
    await onCreate("Ana"); await onCreate("Maria");
    const keys = fetcher.mock.calls.filter(([path]) => String(path).endsWith("/contacts")).map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says why nobody was created: a limit's own words, or a name that is too long", async () => {
    fetcher.mockResolvedValue(answer(403, { error: messages.Errors.youDoNotHavePermissionToDoThat, details: { reason: "plan_limit", meter: "contacts", limit: 100, used: 100 } }));
    const { onCreate, onChange } = picker();
    expect(await onCreate("Ana")).toBe(messages.Errors.youDoNotHavePermissionToDoThat);
    fetcher.mockClear();
    expect(await onCreate("a".repeat(101))).toBe(messages.ManualGiving.personNameTooLong);
    expect(fetcher).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows nobody, or the chosen person with a way to change and clear them", () => {
    const none = render(h(PersonField, { tenantId: "t1", value: null, onChange: vi.fn() }));
    expect(none).toContain(messages.ManualGiving.noPerson);
    expect(none).not.toContain(messages.ManualGiving.clearPerson);
    const chosen = render(h(PersonField, { tenantId: "t1", value: { id: "p1", label: "Ana Popescu" }, onChange: vi.fn() }));
    expect(chosen).toContain("Ana Popescu");
    expect(chosen).toContain(messages.ManualGiving.clearPerson);
    expect(seen.props!.exclude).toEqual(["p1"]);
  });
});
