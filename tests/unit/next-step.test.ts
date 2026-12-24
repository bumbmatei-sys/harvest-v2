import { expect, it } from "vitest";
import { returnPath, withFrom } from "../../src/lib/next-step";

const tenant = "11111111-1111-4111-8111-111111111111";

it("follows ?from= back only inside the same ministry", () => {
  const inside = `/workspaces/${tenant}/events/22222222-2222-4222-8222-222222222222`;
  expect(returnPath(tenant, inside)).toBe(inside);
  expect(withFrom(`/workspaces/${tenant}/volunteers?tab=teams`, inside)).toBe(`/workspaces/${tenant}/volunteers?tab=teams&from=${encodeURIComponent(inside)}`);
  for (const bad of ["https://example.invalid/", "//example.invalid", "/workspaces/other/events", `/workspaces/${tenant}/../other`, `/workspaces/${tenant}//evil`,
    `/workspaces/${tenant}/x\\y`, `/workspaces/${tenant}/${"a".repeat(400)}`, "javascript:alert(1)", undefined, ["a"]])
    expect(returnPath(tenant, bad), String(bad)).toBeNull();
});
