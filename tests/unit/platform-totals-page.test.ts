import { afterEach, describe, expect, it, vi } from "vitest";

// The totals page answers "not found" while its switch is off, before it looks at who is asking.
vi.mock("server-only", () => ({}));
const session = vi.fn();
vi.mock("../../src/server/page-session", () => ({ optionalSession: session }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
const { default: TotalsPage, generateMetadata } = await import("../../src/app/platform/totals/page");

afterEach(() => vi.unstubAllEnvs());

describe("the totals page", () => {
  it.each(["", "disabled", "1"])("is not found with the switch at %s", async (value) => {
    vi.stubEnv("HARVEST_TOTALS_REPORT", value);
    await expect(TotalsPage()).rejects.toThrow("NOT_FOUND");
    await expect(generateMetadata()).resolves.not.toHaveProperty("title");
    expect(session).not.toHaveBeenCalled();
  });
});
