import { describe, expect, it } from "vitest";
import { safeMailHtml } from "../../src/server/office-provider/mail-html";
import { demoMailbox } from "../../src/server/office-provider/demo-mailbox";
import { splitQuoted } from "../../src/components/office/mail/mail-body";

describe("message HTML is rebuilt from an allow list", () => {
  it("drops scripts, styles, forms, frames and event handlers, and keeps the words", () => {
    const { html } = safeMailHtml('<html><head><title>t</title><style>p{}</style></head><body onload="x()"><p onclick="x()" style="background:url(https://t.example/a)">Hello <custom>there</custom></p>'
      + '<script>steal()</script><iframe src="https://evil.example"></iframe><form action="https://evil.example"><input value="v"><button>Go</button></form><svg><script>x</script></svg><meta http-equiv="refresh" content="0"></body></html>');
    expect(html).toBe("<p>Hello there</p>");
  });
  it("keeps only web and mail links, and escapes text and attributes", () => {
    expect(safeMailHtml('<a href="javascript:alert(1)">a</a><a href=" JaVaScRiPt:alert(1)">b</a><a href="data:text/html,x">c</a>').html).toBe("<a>a</a><a>b</a><a>c</a>");
    expect(safeMailHtml('<a href="https://ok.example/?q=&quot;x">l</a>').html).toBe('<a href="https://ok.example/?q=&quot;x" target="_blank" rel="nofollow noopener noreferrer ugc">l</a>');
    expect(safeMailHtml("<p>&lt;script&gt;x&lt;/script&gt;</p>").html).toBe("<p>&lt;script&gt;x&lt;/script&gt;</p>");
  });
  it("blocks remote pictures until asked, keeps inline ones and nothing else", () => {
    const { html, remoteImages } = safeMailHtml('<img src="https://t.example/p.gif" alt="x" onerror="y()"><img src="data:image/png;base64,AAAA"><img src="http://plain.example/a.png"><img src="data:image/svg+xml;base64,AAAA">');
    expect(remoteImages).toBe(true);
    expect(html).toBe('<img data-remote-src="https://t.example/p.gif" alt="x"><img src="data:image/png;base64,AAAA" alt=""><img alt=""><img alt="">');
    expect(safeMailHtml("<p>no pictures</p>").remoteImages).toBe(false);
  });
  it("folds quoted mail, once", () => {
    expect(safeMailHtml("<p>Yes.</p><blockquote><p>Q</p><blockquote>older</blockquote></blockquote>").html)
      .toBe('<p>Yes.</p><details class="quote"><summary>•••</summary><blockquote><p>Q</p><blockquote>older</blockquote></blockquote></details>');
  });
  it("splits quoted plain text", () => {
    expect(splitQuoted("Yes, free.\n\n> Is it free?")).toEqual({ text: "Yes, free.", quoted: "> Is it free?" });
    expect(splitQuoted("Hi\nOn Mon, Sam wrote:\nold")).toEqual({ text: "Hi", quoted: "On Mon, Sam wrote:\nold" });
    expect(splitQuoted("> only a quote")).toEqual({ text: "> only a quote", quoted: "" });
  });
});

describe("demo mailbox", () => {
  it("is about 25 synthetic conversations on reserved example addresses", () => {
    const messages = demoMailbox(new Date("2026-12-23T12:00:00Z"));
    const threads = new Set(messages.map((message) => message.threadRef));
    expect(threads.size).toBe(25);
    for (const address of messages.flatMap((message) => [message.from, ...message.to, ...(message.cc ?? [])])) expect(address).toMatch(/@([a-z]+\.)?example(\.test)?$|@example\.test$/);
    expect(new Set(messages.map((message) => message.ref)).size).toBe(messages.length);
  });
});
