import { describe, expect, it } from "vitest";
import { onlyForItsPage, pagePersonHeader } from "../../src/lib/page-person";

describe("whose page a request comes from", () => {
  const session = { user: { id: "first" } };
  it("answers another account's page as signed out, and leaves every other request alone", () => {
    expect(onlyForItsPage(session, new Headers({ [pagePersonHeader]: "second" }))).toBeNull();
    expect(onlyForItsPage(session, new Headers({ [pagePersonHeader]: "first" }))).toBe(session);
    expect(onlyForItsPage(session, new Headers())).toBe(session);
    expect(onlyForItsPage(null, new Headers({ [pagePersonHeader]: "first" }))).toBeNull();
  });
});
