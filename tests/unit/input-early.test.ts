import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Input } from "@/components/ui/input";

// The server's page is what a person sees before it is ready: words typed into a box the app controls are replaced when it becomes ready.
describe("a search box before the page is ready", () => {
  const drawn = (props: React.ComponentProps<"input">) => renderToString(createElement(Input, props));
  const onChange = () => {};
  it("waits when the app controls it", () => {
    expect(drawn({ type: "search", value: "", onChange })).toContain('readOnly=""');
  });
  it("is left alone when the form keeps its own words, or it is not a search", () => {
    expect(drawn({ type: "search", name: "q", defaultValue: "grace" })).not.toContain("readOnly");
    expect(drawn({ type: "text", value: "", onChange })).not.toContain("readOnly");
  });
});
