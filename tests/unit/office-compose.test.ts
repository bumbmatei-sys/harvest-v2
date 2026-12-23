import { describe, expect, it } from "vitest";
import { composed } from "../../src/server/office-provider/mail-compose";
import { replyRecipients } from "../../src/lib/office/mail";
import { previewText } from "../../src/lib/office/mail-text";
import { mailTone } from "../../src/lib/office/mail-people";

const message = { ref: "m", subject: "S", body: "", from: "Pat <pat@example.test>", to: ["me@example.test", "sam@example.test"], cc: ["Kim <kim@example.test>", "ME@example.test"] };

describe("reply recipients", () => {
  it("answers the sender, and everyone else on reply all, never the mailbox itself", () => {
    expect(replyRecipients(message, "reply", "me@example.test")).toEqual({ to: ["pat@example.test"], cc: [] });
    expect(replyRecipients(message, "replyAll", "me@example.test")).toEqual({ to: ["pat@example.test", "sam@example.test"], cc: ["kim@example.test"] });
  });
  it("answers the people you wrote to when the message is your own", () => {
    expect(replyRecipients({ ...message, from: "me@example.test" }, "reply", "me@example.test")).toEqual({ to: ["sam@example.test"], cc: [] });
    // One per person, whatever the capitals.
    expect(replyRecipients({ ...message, from: "me@example.test", to: ["Ann@example.test", "ann@example.test"], cc: ["ANN@example.test", "Kim@example.test", "kim@example.test"] }, "replyAll", "me@example.test")).toEqual({ to: ["Ann@example.test"], cc: ["Kim@example.test"] });
    expect(replyRecipients({ ...message, from: "Pat@example.test", to: ["pat@example.test", "Sam@example.test", "sam@example.test"], cc: [] }, "replyAll", "me@example.test")).toEqual({ to: ["Pat@example.test", "Sam@example.test"], cc: [] });
  });
});

describe("outgoing text", () => {
  it("builds text and HTML from the allow-listed document and refuses anything else", () => {
    const out = composed({ body: "old", doc: { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a < b" }] }] }] }] } });
    expect(out).toMatchObject({ body: "a < b", html: "<ul><li><p>a &lt; b</p></li></ul>" });
    expect(() => composed({ body: "", doc: { type: "doc", content: [{ type: "image", attrs: { src: "x" } }] } })).toThrow();
    expect(composed({ body: "plain" })).toEqual({ body: "plain" });
  });
});

describe("preview text", () => {
  it("shows what was written, not the quoted history", () => {
    expect(previewText("Yes.\n\n> Is the hall free?")).toBe("Yes.");
    expect(previewText("", '<p>Confirmed for <b>June</b>.</p><details class="quote"><summary>•••</summary><blockquote><p>Old</p></blockquote></details>')).toBe("Confirmed for June.");
  });
});

describe("person colour", () => {
  it("is the same from a name and from the address that spells it", () => {
    expect(mailTone("ruth.okafor@example.test")).toBe(mailTone("Ruth Okafor"));
  });
});
