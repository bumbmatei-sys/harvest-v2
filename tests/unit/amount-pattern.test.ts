import { expect, it } from "vitest";
import { amountIn } from "../amount-pattern";

it("finds an amount as text or a number", () => {
  for (const leaked of ['{"amountCents":"9000"}', '{"amountCents":9000}', "[9000,1]", "raised 9000 cents", '"9000.50"', '{"amountCents":-9000}']) expect(leaked).toMatch(amountIn("9000"));
});
it("ignores the same digits inside an id or a longer number", () => {
  for (const other of ["1f2c9d30-77aa-4b1e-9c11-a6b096900094", "aaaa-9000-bbbb", '"19000"', '"90000"', "c9000f"]) expect(other).not.toMatch(amountIn("9000"));
});
