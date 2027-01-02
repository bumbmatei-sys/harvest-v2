import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { artIds, blockTypes, partOf, defaultBrand, emailDocumentSchema, httpsUrl, moveBlock, newBlock, type EmailDocument } from "@/lib/email/blocks";
import { blockToFix, inboxCheck, inboxReady } from "@/lib/email/inbox-check";
import { amount } from "@/lib/email/parts/giving";
import { contrast, onColor, renderEmail } from "@/lib/email/render";
import { rowIconFiles } from "@/lib/email/rows";
import { blankDocument, templateDocument, templateIds } from "@/lib/email/templates";

const context = { unsubscribe: "https://newsletter.example.test/unsubscribe?t=1", ministryName: "Grace Church", firstName: "Ana", preheader: "Short preview" };
const brand = { ...defaultBrand, address: "1 Main Street, Springfield" };
const doc = (blocks: EmailDocument["blocks"]): EmailDocument => ({ version: 2, brand, blocks });
const render = (blocks: EmailDocument["blocks"], extra = {}) => renderEmail(doc(blocks), { ...context, ...extra });

describe("email renderer", () => {
  it("renders every block type with the compliance footer and a plain-text alternative", () => {
    const copy = { title: "T", heading: "H", text: "Body", button: "Go", cite: "C", date: "D", time: "9", location: "L", caption: "Cap", leftHeading: "a", leftText: "b", rightHeading: "c", rightText: "d", linkOne: "One", linkTwo: "Two", note: "N" };
    for (const type of blockTypes) {
      const block = newBlock(type, copy, "id-" + type);
      const out = render([block]);
      expect(out.html).toContain('width="600"');
      expect(out.html).toContain("Unsubscribe");
      expect(out.html).toContain("1 Main Street, Springfield");
      expect(out.text).toContain("Unsubscribe: https://newsletter.example.test/unsubscribe?t=1");
      expect(out.text).toContain("1 Main Street, Springfield");
      expect(out.headers["List-Unsubscribe"]).toContain("https://newsletter.example.test");
    }
  });

  it("escapes user text and never emits user-controlled markup", () => {
    const hostile = '<script>alert(1)</script>"><img src=x onerror=1>';
    const blocks = [
      { id: "b-hero", type: "hero", imageUrl: "", alt: "", heading: hostile, text: hostile, buttonLabel: hostile, buttonUrl: "https://example.com/?a=1&b=\"2\"" },
      { id: "b-quote", type: "quote", text: hostile, cite: hostile },
      { id: "b-cols", type: "columns", leftHeading: hostile, leftText: hostile, rightHeading: hostile, rightText: hostile },
      { id: "b-foot", type: "footer", note: hostile },
    ] as EmailDocument["blocks"];
    const out = render(blocks, { ministryName: hostile });
    expect(out.html).not.toContain("<script");
    expect(out.html).not.toContain("<img src=x");
    expect(out.html).toContain("&lt;script&gt;");
    expect(out.html).toContain("a=1&amp;b=%222%22");
  });

  it("uses Outlook-safe button markup", () => {
    const out = render([{ id: "b-give", type: "giving", heading: "Give", text: "", buttonLabel: "Give now", buttonUrl: "https://example.com/give" }]);
    expect(out.html).toContain("<!--[if mso]><v:roundrect");
    expect(out.html).toContain("<w:anchorlock/>");
    expect(out.html).toContain('<!--[if !mso]><!--><a href="https://example.com/give"');
    expect(out.html).toContain("<!--<![endif]-->");
    expect(out.text).toContain("Give now: https://example.com/give");
  });

  it("allows https links and images only", () => {
    expect(httpsUrl("http://example.com")).toBeNull();
    expect(httpsUrl("javascript:alert(1)")).toBeNull();
    expect(httpsUrl("https://user:pw@example.com")).toBeNull();
    const bad = { id: "b-hero", type: "hero", imageUrl: "http://example.com/a.png", alt: "x", heading: "H", text: "", buttonLabel: "Go", buttonUrl: "javascript:alert(1)" } as EmailDocument["blocks"][number];
    const out = render([bad]);
    expect(out.html).not.toContain("http://example.com");
    expect(out.html).not.toContain("javascript:");
    expect(emailDocumentSchema.safeParse({ version: 2, brand, blocks: [bad] }).success).toBe(false);
    const fixed = { ...bad, imageUrl: "https://example.com/a.png", buttonUrl: "https://example.com/go" } as EmailDocument["blocks"][number];
    const ok = emailDocumentSchema.safeParse({ version: 2, brand, blocks: [fixed] });
    expect(ok.success).toBe(true);
    expect(render([fixed]).html).toContain('alt="x"');
  });

  it("always appends the footer, even when the document has none and no address is set", () => {
    const out = renderEmail({ version: 2, brand: defaultBrand, blocks: [{ id: "b-div", type: "divider" }] }, context);
    expect(out.html).toContain("Unsubscribe");
    expect(out.html).toContain("Mailing address not set");
    expect(() => renderEmail(doc([{ id: "b-div", type: "divider" }]), { ...context, unsubscribe: "http://insecure.test" })).toThrow();
  });

  it("merges fields with fallbacks and applies brand tokens", () => {
    const out = renderEmail(doc([{ id: "b-text", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello {{firstName}} from {{ministryName}}" }] }] } }]), { unsubscribe: context.unsubscribe });
    expect(out.html).toContain("Hello friend from our ministry");
    const branded = renderEmail({ version: 2, brand: { ...brand, primary: "#112233", font: "verdana", buttonRadius: "pill" }, blocks: [{ ...newBlock("hero", { button: "Go", heading: "H" }, "b-hero"), buttonUrl: "https://example.org/go" } as EmailDocument["blocks"][number]] }, context);
    expect(branded.html).toContain("#112233");
    expect(branded.html).toContain("Verdana");
    expect(onColor("#112233")).toBe("#ffffff");
    expect(onColor("#f4f1ea")).toBe("#1a1a1a");
  });

  it("drops unsupported text formats instead of rejecting the document", () => {
    const parsed = emailDocumentSchema.parse({ version: 2, brand, blocks: [{ id: "b-text", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [
      { type: "text", text: "kept", marks: [{ type: "bold" }, { type: "strike" }, { type: "link", attrs: { href: "https://example.com" } }] }] }] } }] });
    const out = renderEmail(parsed, context);
    expect(out.html).toContain("<strong>kept</strong>");
    expect(out.html).not.toContain("<s>");
    expect(out.text).toContain("kept (https://example.com/)");
  });

  it("moves blocks", () => expect(moveBlock([1, 2, 3], 0, 2)).toEqual([2, 3, 1]));
});

describe("inbox check", () => {
  it("flags the deterministic problems", () => {
    const hero = newBlock("hero", { heading: "H", button: "Go" }, "b-hero");
    const bad = inboxCheck({ subject: "", preheader: "", doc: { version: 2, brand: defaultBrand, blocks: [hero] } });
    const level = (id: string) => bad.find(check => check.id === id)?.level;
    expect(level("subject")).toBe("fail");
    expect(level("preview")).toBe("warn");
    expect(level("address")).toBe("fail");
    expect(level("links")).toBe("fail");
    expect(inboxReady(bad)).toBe(false);
    const withImage = { ...hero, imageUrl: "https://example.com/a.png", buttonUrl: "https://example.com", alt: "" } as typeof hero;
    const good = inboxCheck({ subject: "A fine subject", preheader: "p", doc: { version: 2, brand, blocks: [withImage] } });
    expect(good.find(check => check.id === "imageAlt")).toMatchObject({ level: "warn", count: 1 });
    expect(inboxReady(good)).toBe(true);
    expect(inboxCheck({ subject: "x".repeat(70), preheader: "p", doc: doc([withImage]) }).find(check => check.id === "subject")?.level).toBe("warn");
  });
});

describe("starter templates", () => {
  it("ships nine templates that validate, render and pass the inbox check", () => {
    expect(templateIds).toHaveLength(9);
    for (const id of templateIds) {
      const template = templateDocument(id, brand);
      expect(emailDocumentSchema.safeParse(template).success, id).toBe(true);
      const html = renderEmail(template, context);
      expect(html.html, id).toContain("Unsubscribe");
      expect(html.text.length, id).toBeGreaterThan(80);
      const checks = inboxCheck({ subject: "Subject", preheader: "Preview", doc: template });
      // Buttons need a destination before sending; that is the only expected failure on a fresh template.
      expect(checks.filter(check => check.level === "fail" && check.id !== "links"), id).toEqual([]);
      expect(new Set(template.blocks.map(block => block.id)).size).toBe(template.blocks.length);
    }
  });
});

it("leaves a button part nobody filled in out of the email, and asks for a link only where there are words", () => {
  const empty = newBlock("hero", {}, "b-empty"), worded = { ...newBlock("hero", {}, "b-worded"), buttonLabel: "Give" } as EmailDocument["blocks"][number];
  expect(render([empty]).html).not.toContain('class="em-pad em-hero"');
  expect(inboxCheck({ subject: "S", preheader: "P", doc: doc([empty]) }).find((check) => check.id === "links")?.level).toBe("pass");
  expect(inboxCheck({ subject: "S", preheader: "P", doc: doc([worded]) }).find((check) => check.id === "links")?.level).toBe("fail");
});

describe("the drawn look", () => {
  const event = { id: "b-event", type: "event", title: "Community lunch", date: "Sunday, 27 December", time: "12:00", location: "Fellowship hall", buttonLabel: "", buttonUrl: "" } as EmailDocument["blocks"][number];

  it("draws a soft grey canvas with white cards, and turns the old beige default into it", () => {
    const html = render([event]).html;
    expect(html).toContain('bgcolor="#f1f3f3"');
    expect(html).toContain("border-radius:22px");
    expect(renderEmail({ version: 2, brand: { ...brand, canvas: "#f4f1ea" }, blocks: [event] }, context).html).not.toContain("#f4f1ea");
    expect(renderEmail({ version: 2, brand: { ...brand, canvas: "#e8eefc" }, blocks: [event] }, context).html).toContain('bgcolor="#e8eefc"');
  });

  it("puts the day of an event in a red tile, and a calendar mark when the date names no day", () => {
    const html = render([event]).html;
    expect(html).toContain('bgcolor="#e11d48"');
    expect(html).toMatch(/>SUN<\/span><span[^>]*>27</);
    expect(render([{ ...event, date: "Christmas Eve" } as typeof event]).html).toContain("&#x25A6;");
  });

  it("keeps a button's words readable in any ministry colour", () => {
    for (const primary of ["#2f80ed", "#ffd54f", "#7f7f7f", "#1f4d3a", "#ffffff", "#000000"]) {
      const out = renderEmail({ version: 2, brand: { ...brand, primary }, blocks: [{ id: "b-give", type: "giving", heading: "Give", text: "", buttonLabel: "Give", buttonUrl: "https://example.org/give" }] }, context);
      const [, fill] = /bgcolor="(#[0-9a-f]{6})" class="em-button"/.exec(out.html)!;
      const [, words] = /<a href="https:\/\/example\.org\/give"[^>]*[;"]color:(#[0-9a-f]{6})/.exec(out.html)!;
      expect(contrast(words!, fill!), primary).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("stays well under the size where Gmail cuts a mail", () => {
    for (const id of templateIds) expect(Buffer.byteLength(renderEmail(templateDocument(id, brand), context).html), id).toBeLessThan(60_000);
  });
});

describe("the drawn parts", () => {
  const parts = [
    { id: "b-events", type: "events", items: [{ front: "date", day: "Sun 27", title: "Sunday service", detail: "10:00 AM, Main hall", url: "https://example.org/e" }, { front: "date", day: "Thu 31", title: "Prayer" }] },
    { id: "b-facts", type: "facts", items: [{ front: "icon", icon: "pin", color: "teal", title: "Main hall", detail: "12 Quay Street" }, { front: "icon", icon: "people", color: "violet", title: "Children are welcome" }] },
    { id: "b-verse", type: "verse", text: "Behold, I make all things new.", reference: "Revelation 21:5", imageUrl: "", alt: "", art: "verse" },
    { id: "b-articles", type: "articles", items: [{ front: "picture", art: "thumb-growth", title: "The harbor kitchen", detail: "4 min read", url: "https://example.org/a" }] },
    { id: "b-give", type: "giving", heading: "Winter shelter", text: "", raised: "$6,800", goal: "$10,000", buttonLabel: "Give", buttonUrl: "https://example.org/give" },
    { id: "b-photos", type: "photos", items: [{ imageUrl: "", alt: "", art: "wheat" }, { imageUrl: "", alt: "", art: "dunes" }, { imageUrl: "", alt: "", art: "hills" }], more: "+18" },
    { id: "b-prayer", type: "prayer", items: [{ front: "none", title: "Rain in the next two weeks" }, { front: "none", title: "" }] },
    { id: "b-sign", type: "signoff", name: "Daniel Park", role: "Pastor", imageUrl: "", alt: "" },
    { id: "b-social", type: "social", links: [{ label: "Instagram", url: "https://instagram.com/x" }, { label: "Watch", url: "https://youtu.be/x" }] },
  ] as EmailDocument["blocks"];

  it("validates, and says every word again in the plain text", () => {
    expect(emailDocumentSchema.safeParse(doc(parts)).success).toBe(true);
    const out = render(parts, { sentOn: new Date("2026-12-26T12:00:00Z") });
    for (const words of ["Sunday service", "10:00 AM, Main hall", "Children are welcome", "Behold, I make all things new.", "Revelation 21:5", "4 min read", "$6,800 of $10,000 on December 26", "Rain in the next two weeks", "Daniel Park, Pastor", "Instagram: https://instagram.com/x"]) expect(out.text, words).toContain(words);
  });

  it("uses Harvest's pictures from the unsubscribe page's address until the ministry chooses its own", () => {
    const html = render(parts).html;
    for (const name of ["verse.jpg", "thumb-growth.jpg", "wheat.jpg", "icon-pin.png", "icon-people.png", "social-instagram.png", "social-youtube-dark.png"]) expect(html, name).toContain(`https://newsletter.example.test/email/${name}`);
    expect(render(parts, { assetOrigin: "https://app.example.org" }).html).toContain("https://app.example.org/email/verse.jpg");
    expect(html).toContain("+18");
    expect(html).toContain('width="68%"');
  });

  it("ships every picture and icon it names", () => {
    const files = readdirSync("public/email");
    for (const name of artIds) expect(files, name).toContain(`${name}.jpg`);
    for (const name of Object.values(rowIconFiles)) expect(files).toContain(name);
    for (const network of ["web", "instagram", "youtube", "facebook"]) expect(files).toEqual(expect.arrayContaining([`social-${network}.png`, `social-${network}-dark.png`]));
  });

  it("asks for the link of a button that has words", () => {
    const check = inboxCheck({ subject: "S", preheader: "P", doc: doc([{ id: "b-button", type: "button", label: "See more", url: "" }]) });
    expect(check.find((item) => item.id === "links")?.level).toBe("fail");
  });
});

describe("the nine drawn emails", () => {
  // Bible text is the King James Version (founder, 25 December 2026).
  const kjv: Record<string, string> = { "Revelation 21:5": "Behold, I make all things new.", "1 Thessalonians 5:17": "Pray without ceasing.", "Psalm 119:105": "Thy word is a lamp unto my feet, and a light unto my path.",
    "2 Corinthians 9:7": "God loveth a cheerful giver.", "Isaiah 9:6": "For unto us a child is born, unto us a son is given." };

  it("quote the Bible only from the King James Version", () => {
    let seen = 0;
    for (const id of templateIds) for (const block of templateDocument(id).blocks) {
      const reference = block.type === "verse" ? block.reference : block.type === "quote" ? block.cite : "";
      if (!/\d+:\d+/.test(reference)) continue;
      seen++;
      expect((block as { text: string }).text, `${id} ${reference}`).toBe(kjv[reference]);
    }
    expect(seen).toBeGreaterThanOrEqual(5);
  });

  it("write American dates, times and spelling", () => {
    const words = templateIds.map((id) => renderEmail(templateDocument(id), context).text).join("\n");
    expect(words).not.toMatch(/neighbour|harbour kitchen|colour|favour|\b\d{1,2} (January|February|November|December)\b|\d(:\d\d)? ?(am|pm)\b/);
  });

  it("bring their own colour until the ministry has chosen one", () => {
    expect(templateDocument("mission-report").brand.primary).toBe("#a8431f");
    expect(templateDocument("mission-report", { ...defaultBrand, primary: "#123456" }).brand.primary).toBe("#123456");
  });
});

describe("rebuilding the nine emails from a blank one", () => {
  // Every part of every block can be chosen in the editor's settings: what a template holds is set here only through what each block offers.
  it("gives the same email", () => {
    for (const id of templateIds) {
      const template = templateDocument(id, brand);
      const blocks = template.blocks.map((wanted) => {
        const part = partOf(wanted.type), made = newBlock(wanted.type, {}, wanted.id) as Record<string, unknown>;
        const offered = new Set(part.fields.map(([key]) => key));
        // Written text is typed into the letter itself; links of the social row are edited as a list.
        if (wanted.type === "text") offered.add("doc");
        if (wanted.type === "social") offered.add("links");
        for (const key of Object.keys(made)) if (!(key in wanted) && key !== "items") delete made[key];
        for (const [key, value] of Object.entries(wanted)) {
          if (key === "id" || key === "type") continue;
          if (key === "items") {
            const rows = new Set(part.rows!.fields.map(([name]) => name));
            expect((value as unknown[]).length).toBeLessThanOrEqual(part.rows!.max);
            for (const row of value as Record<string, unknown>[]) for (const name of Object.keys(row)) if (name !== "alt") expect(rows.has(name), `${id} ${wanted.type} row ${name}`).toBe(true);
          } else if (!(offered.has(key)) && value !== "") expect.fail(`${id}: ${wanted.type}.${key} is not offered`);
          made[key] = value;
        }
        return made as unknown as EmailDocument["blocks"][number];
      });
      const rebuilt = { ...blankDocument(brand), brand: template.brand, blocks };
      expect(emailDocumentSchema.safeParse(rebuilt).success, id).toBe(true);
      expect(renderEmail(rebuilt, { ...context, sentOn: new Date(0) }).html, id).toBe(renderEmail(template, { ...context, sentOn: new Date(0) }).html);
    }
  });
});

describe("a ministry's own colours", () => {
  // Near black, near white, yellow, pale, lime, amber and the app's blue.
  const colours = ["#050505", "#fdfdfd", "#ffd54f", "#ffe9a8", "#c6ff00", "#ffb300", "#176fe6"];
  const parts = [
    { id: "b-head", type: "header", title: "Grace Church", showLogo: true, align: "left" },
    { id: "b-give", type: "giving", heading: "Kitchen", text: "", raised: "$5", goal: "$10", buttonLabel: "Give", buttonUrl: "https://example.org/give" },
  ] as EmailDocument["blocks"];
  const out = (primary: string, canvas = "#f1f3f3") => renderEmail({ version: 2, brand: { ...brand, primary, canvas }, blocks: parts }, context).html;
  const found = (html: string, pattern: RegExp) => { const match = pattern.exec(html); expect(match, String(pattern)).not.toBeNull(); return match!.slice(1) as string[]; };

  it.each(colours)("%s: initials, button and bar can be read and seen in light and dark", (primary) => {
    const html = out(primary);
    const [mark, initials] = found(html, /class="em-mark"[^>]*bgcolor="(#[0-9a-f]{6})" style="[^"]*;color:(#[0-9a-f]{6})/);
    const [fill] = found(html, /bgcolor="(#[0-9a-f]{6})" class="em-button"/);
    const [words] = found(html, /class="em-onfill" style="[^"]*;color:(#[0-9a-f]{6})/);
    const [bar] = found(html, /class="em-fill"[^>]*bgcolor="(#[0-9a-f]{6})"/);
    const [barNight] = found(html, /\.em-fill\{background:(#[0-9a-f]{6})/);
    const [fillNight] = found(html, /\.em-button\{background:(#[0-9a-f]{6})/);
    const [wordsNight] = found(html, /\.em-onfill\{color:(#[0-9a-f]{6})/);
    const [markNight, initialsNight] = found(html, /\.em-mark\{background:(#[0-9a-f]{6})!important;color:(#[0-9a-f]{6})/);
    for (const [ink, behind] of [[initials, mark], [words, fill], [wordsNight, fillNight], [initialsNight, markNight]]) expect(contrast(ink!, behind!), primary).toBeGreaterThanOrEqual(4.5);
    // Shapes without words against what is behind them: the card and canvas in light; in dark the card, and the bar's own track.
    for (const [shape, behind] of [[bar, "#ffffff"], [mark, "#f1f3f3"], [barNight, "#1f2023"], [barNight, "#34363b"], [markNight, "#111214"]]) expect(contrast(shape!, behind!), `${primary} ${shape}`).toBeGreaterThanOrEqual(1.9);
    // A button carries words, so it only has to be told apart from its card.
    for (const [shape, behind] of [[fill, "#ffffff"], [fillNight, "#1f2023"]]) expect(contrast(shape!, behind!), `${primary} ${shape}`).toBeGreaterThanOrEqual(1.25);
  });

  it.each(["#ffe14d", "#1f4d3a", "#a62b2b"])("%s stays the button's colour, by day and by night", (primary) => {
    const html = out(primary);
    expect(found(html, /bgcolor="(#[0-9a-f]{6})" class="em-button"/)[0]).toBe(primary);
    expect(found(html, /\.em-button\{background:(#[0-9a-f]{6})/)[0]).toBe(primary);
  });

  const older = (block: object, extra: object = {}) => renderEmail({ version: 2, brand, blocks: [block] } as EmailDocument, { ...context, ...extra });
  const eventOn = (date: string) => older({ id: "b-event", type: "event", title: "", date, time: "", location: "", buttonLabel: "", buttonUrl: "" });

  it.each([["Saturday, January 9", "9"], ["January 9", "9"], ["24th of December", "24"]])("an older event dated %s shows the day and keeps the words", (date, day) => {
    const { html } = eventOn(date);
    expect(html).toContain(`>${day}</span>`);
    expect(html).toContain(date);
  });

  it.each(["12/24", "Christmas Eve", "Every week at 9:00", "2027"])("an older event dated %s draws no day number and keeps the words", (date) => {
    const { html } = eventOn(date);
    expect(html).toContain(date);
    expect(html).not.toMatch(/font-size:21px">\d+<\/span>/);
  });

  it("does not print a date twice when the tile shows all of it", () => {
    expect(eventOn("Sun 27").html.replace(/<[^>]+>/g, " ")).not.toContain("Sun 27");
  });

  it("keeps an older picture with no words, on the left too", () => {
    const { html } = older({ id: "b-side", type: "imageText", imageUrl: "https://example.org/a.jpg", alt: "Choir", heading: "", text: "", side: "left" });
    expect(html).toContain('src="https://example.org/a.jpg"');
  });

  it("dates the email in the ministry's time zone", () => {
    const head = { id: "b-head", type: "header", title: "Grace Church", showLogo: true, align: "left" };
    const evening = { sentOn: new Date("2026-12-26T01:00:00Z") };
    expect(older(head, { ...evening, timeZone: "America/New_York" }).html).toContain("December 25");
    expect(older(head, { ...evening, timeZone: "UTC" }).html).toContain("December 26");
  });

  it("keeps every word on a dark background readable", () => {
    const doc2 = { version: 2, brand: { ...brand, canvas: "#101418", primary: "#1f4d3a" }, blocks: [
      { id: "b-head", type: "header", title: "Grace Church", showLogo: true, align: "left" },
      { id: "b-text", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] } },
      { id: "b-title", type: "title", text: "This week" },
      { id: "b-sign", type: "signoff", name: "Daniel Park", role: "Pastor", imageUrl: "", alt: "" },
      { id: "b-open", type: "hero", style: "open", imageUrl: "", alt: "", kicker: "Report", heading: "Ten days", text: "We came.", buttonLabel: "", buttonUrl: "" },
    ] } as EmailDocument;
    const html = renderEmail(doc2, context).html.split("<body")[1]!;
    for (const words of ["Grace Church", "Hello", "This week", "Daniel Park", "Pastor", "Report", "Ten days", "We came.", "Unsubscribe", "1 Main Street"]) {
      const at = html.indexOf(`>${words}`), tag = html.slice(html.lastIndexOf("<", at), at);
      const colour = /[;"]color:(#[0-9a-f]{6})/.exec(tag)?.[1];
      expect(colour, words).toBeDefined();
      expect(contrast(colour!, "#101418"), words).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("wraps a long address, keeps blocked pictures inside the screen and an old right-hand picture on the right", () => {
    const address = `https://example.org/${"a".repeat(200)}`;
    const html = render([
      { id: "b-rows", type: "events", items: [{ front: "date", day: "Sun 3", title: "Service", detail: address }] },
      { id: "b-hero", type: "hero", imageUrl: "https://example.org/a.jpg", alt: "Our hall", heading: "H", text: "", buttonLabel: "", buttonUrl: "" },
      { id: "b-it", type: "imageText", imageUrl: "https://example.org/b.jpg", alt: "Choir", heading: "Meet the choir", text: "Sundays", side: "right" },
    ] as EmailDocument["blocks"]).html;
    expect(html).toContain(`overflow-wrap:anywhere;margin:0`);
    expect(html).toContain("aspect-ratio:auto");
    expect(html.indexOf("Meet the choir")).toBeLessThan(html.indexOf("https://example.org/b.jpg"));
  });
});

describe("the picture card's layouts and the button switch", () => {
  const card = (extra: object) => render([{ id: "b-hero", type: "hero", imageUrl: "https://example.org/wheat.jpg", alt: "Wheat", heading: "A new year", text: "Begun together", buttonLabel: "See what is on", buttonUrl: "https://example.org/on", ...extra } as EmailDocument["blocks"][number]]);

  it("lays the words on the picture, on a dark panel", () => {
    const { html, text } = card({ style: "over" });
    expect(html).toContain("background-image:url('https://example.org/wheat.jpg')");
    expect(html).toContain("A new year");
    expect(html).not.toContain('<img src="https://example.org/wheat.jpg"');
    expect(text).toContain("See what is on: https://example.org/on");
  });

  it("leaves the picture out without losing the choice", () => {
    const { html } = card({ style: "plain" });
    expect(html).toContain("A new year");
    expect(html).not.toContain("wheat.jpg");
  });

  it("sends no button when it is switched off", () => {
    const { html, text } = card({ noButton: true });
    expect(html).not.toContain("See what is on");
    expect(text).not.toContain("example.org/on");
  });
});

describe("the blocks written by hand", () => {
  const made = [
    { id: "b-side", type: "sideBySide", title: "A garden on the roof", text: "Twelve boxes.", buttonLabel: "Read the story", buttonUrl: "https://example.org/story", imageUrl: "", alt: "", art: "wheat" },
    { id: "b-pair", type: "beforeAfter", items: [{ imageUrl: "", alt: "", art: "dunes", label: "Before" }, { imageUrl: "", alt: "", art: "seedling", label: "After" }] },
    { id: "b-num", type: "numbers", heading: "This month", items: [{ number: "640", meaning: "meals shared" }, { number: "9", meaning: "baptisms" }] },
    { id: "b-step", type: "steps", heading: "The new kitchen", items: [{ title: "Floor", detail: "Finished", state: "done" }, { title: "Stove", detail: "We are here", state: "now" }, { title: "Supper", detail: "", state: "next" }] },
    { id: "b-note", type: "notice", icon: "clock", title: "One hour later", text: "We start at 11:00 AM." },
    { id: "b-team", type: "team", heading: "Say hello", items: [{ name: "Daniel Park", role: "Pastor" }, { name: "", role: "" }] },
  ] as EmailDocument["blocks"];

  it("puts every word in both the page and the plain text", () => {
    const { html, text } = render(made);
    for (const word of ["A garden on the roof", "Read the story", "Before", "After", "640", "meals shared", "The new kitchen", "We are here", "One hour later", "We start at 11:00 AM.", "Daniel Park", "Pastor"]) {
      expect(html).toContain(word);
      expect(text).toContain(word);
    }
    expect(html).toContain("https://example.org/story");
    expect(text).toContain("[x] Floor: Finished");
    expect(emailDocumentSchema.safeParse(doc(made)).success).toBe(true);
  });

  it("sends nothing for a part nobody filled in", () => {
    const empty = (["sideBySide", "numbers", "steps", "notice", "team"] as const).map((type, index) => newBlock(type, {}, `b-empty${index}`));
    const { text } = render(empty);
    expect(text).not.toContain("[");
    expect(render(empty).html).not.toContain('class="em-card"');
  });
});

describe("the blocks picked from the ministry's own", () => {
  const offer = (type: "course" | "ebook" | "community", title: string) => ({ id: `b-${type}`, type, kicker: `Kind ${type}`, title, line: `About ${type}`, buttonLabel: `Open ${type}`, url: `https://example.org/${type}`, imageUrl: "", alt: "", art: "hills" });
  const made = [offer("course", "First steps in prayer"), offer("ebook", "Forty days of light"), offer("community", "Young adults"),
    { id: "b-read", type: "readings", heading: "Read with us", items: [{ day: "M", passage: "Psalm 23" }, { day: "T", passage: "" }], buttonLabel: "Open the plan", url: "https://example.org/plan" }] as EmailDocument["blocks"];

  it("puts every word and address in both the page and the plain text", () => {
    const { html, text } = render(made);
    for (const word of ["Kind course", "First steps in prayer", "About course", "Forty days of light", "Young adults", "Read with us", "Psalm 23", "https://example.org/course", "https://example.org/ebook", "https://example.org/community", "https://example.org/plan"]) {
      expect(html).toContain(word);
      expect(text).toContain(word);
    }
    expect(emailDocumentSchema.safeParse(doc(made)).success).toBe(true);
  });

  it("sends nothing for one nobody filled in, and no link without a secure address", () => {
    const empty = (["course", "ebook", "community", "readings"] as const).map((type, index) => newBlock(type, {}, `b-none${index}`));
    expect(render(empty).html).not.toContain('class="em-card"');
    const { html, text } = render([{ ...made[1]!, url: "" } as EmailDocument["blocks"][number]]);
    expect(text).toContain("Forty days of light");
    expect(html).not.toContain("Open ebook");
    expect(text).not.toContain("Open ebook");
  });
});

describe("the date and place blocks", () => {
  const made = [
    { id: "b-come", type: "coming", month: "", day: "9", weekday: "SAT", title: "A table for everyone", line: "6:00 PM, Main hall", buttonLabel: "I am coming", declineLabel: "No", url: "https://example.org/table", imageUrl: "", alt: "", art: "wheat" },
    { id: "b-date", type: "saveDate", month: "February", day: "14", weekday: "Sunday", title: "Baptism Sunday", line: "10:00 AM", buttonLabel: "See the event", url: "https://example.org/baptism" },
    { id: "b-place", type: "place", title: "Harbour Light Church", line: "12 Quay Street", buttonLabel: "Directions", url: "https://example.org/map" },
  ] as EmailDocument["blocks"];

  it("puts every word and address in both the page and the plain text", () => {
    const { html, text } = render(made);
    for (const word of ["A table for everyone", "Main hall", "I am coming", "Baptism Sunday", "February", "14", "Harbour Light Church", "12 Quay Street", "Directions", "https://example.org/table", "https://example.org/baptism", "https://example.org/map"]) {
      expect(html).toContain(word);
      expect(text).toContain(word);
    }
    expect(emailDocumentSchema.safeParse(doc(made)).success).toBe(true);
    expect(render((["coming", "saveDate", "place"] as const).map((type, index) => newBlock(type, {}, `b-gone${index}`))).html).not.toContain('class="em-card"');
  });
});

describe("the blocks that lead to an answer", () => {
  const coming = (url: string) => ({ id: "b-come", type: "coming", month: "", day: "9", weekday: "SAT", title: "A table for everyone", line: "Main hall", buttonLabel: "Going", declineLabel: "Cannot come", url, imageUrl: "", alt: "", art: "wheat" }) as EmailDocument["blocks"][number];

  it("asks the event page to make the answer ready, and has one plain button for any other address", () => {
    const page = render([coming("https://example.org/@grace/events/supper")]);
    for (const address of ["https://example.org/@grace/events/supper?answer=going", "https://example.org/@grace/events/supper?answer=not-going"]) {
      expect(page.html).toContain(address);
      expect(page.text).toContain(address);
    }
    const other = render([coming("https://example.org/signup")]);
    expect(other.html).toContain("https://example.org/signup");
    expect(other.html).not.toContain("answer=");
    expect(other.html).not.toContain("Cannot come");
  });

  it("is sent without a button where no address was given", () => {
    const made = [coming(""), { id: "b-serve", type: "serve", heading: "A hand", items: [{ title: "Kitchen team", detail: "Saturday" }], buttonLabel: "I can help", url: "" },
      { id: "b-ask", type: "question", heading: "Which evening?", items: ["Tuesday", ""], buttonLabel: "Answer", url: "" }] as EmailDocument["blocks"];
    const { html, text } = render(made);
    for (const word of ["A table for everyone", "Kitchen team", "Which evening?", "Tuesday"]) { expect(html).toContain(word); expect(text).toContain(word); }
    for (const label of ["Going", "I can help", "Answer"]) expect(text).not.toContain(`${label}:`);
    expect(emailDocumentSchema.safeParse(doc(made)).success).toBe(true);
    for (const block of made) expect((partOf(block.type).links?.(block as never) ?? []).length, block.type).toBe(0);
  });

  it("makes every answer to a question open the form, and draws no button that leads nowhere", () => {
    const ask = (url: string) => ({ id: "b-ask", type: "question", heading: "Which evening?", items: ["Tuesday", "Wednesday"], buttonLabel: "Answer", url }) as EmailDocument["blocks"][number];
    const links = (html: string) => [...html.matchAll(/<a href="https:\/\/example\.org\/forms\/evening"[^>]*>([^<]*)<\/a>/g)].map((match) => match[1]);
    expect(links(render([ask("https://example.org/forms/evening")]).html)).toEqual(["Tuesday", "Wednesday"]);
    const bare = render([ask("")]).html;
    expect(bare).toContain("Tuesday");
    expect(bare).not.toContain('class="em-soft"');
  });

  it("leaves no lone address in the plain text where the words of an answer were emptied", () => {
    const { text } = render([{ ...coming("https://example.org/@grace/events/supper"), declineLabel: "" } as EmailDocument["blocks"][number]]);
    expect(text).toContain("Going: https://example.org/@grace/events/supper?answer=going");
    expect(text).not.toContain("answer=not-going");
  });

  it("keeps a long number whole", () => {
    const numbers = (value: string) => render([{ id: "b-num", type: "numbers", heading: "", items: [{ number: value, meaning: "meals" }, { number: "9", meaning: "baptisms" }] } as EmailDocument["blocks"][number]]).html;
    const rows = (html: string) => (html.match(/white-space:nowrap;[^"]*">(?:9|1,000,000,000|640)<\/p><p[^>]*>[a-z]+<\/p><\/td><\/tr>/g) ?? []).length;
    // One row each when long; one row for all when short.
    expect(rows(numbers("1,000,000,000"))).toBe(2);
    expect(rows(numbers("640"))).toBe(1);
  });

  it("renders numbers strictly larger than their labels and heading (point 42)", () => {
    const html = render([{ id: "b-num-hier", type: "numbers", heading: "This month", items: [{ number: "640", meaning: "meals shared" }] } as EmailDocument["blocks"][number]]).html;
    const numberSize = Number(html.match(/font-size:(\d+(?:\.\d+)?)px;[^>]*>640</)?.[1]);
    const headingSize = Number(html.match(/font-size:(\d+(?:\.\d+)?)px;[^>]*>This month</)?.[1]);
    const labelSize = Number(html.match(/font-size:(\d+(?:\.\d+)?)px;[^>]*>meals shared</)?.[1]);
    expect(numberSize).toBeGreaterThan(headingSize);
    expect(headingSize).toBeGreaterThan(labelSize);
  });

  it("renders independent pictures for each team member with initials fallback (point 41)", () => {
    const html = render([{
      id: "b-team-pics",
      type: "team",
      heading: "Our team",
      items: [
        { name: "Daniel Park", role: "Pastor", imageUrl: "https://example.org/daniel.jpg", alt: "Daniel" },
        { name: "Ana Mendes", role: "Welcome", imageUrl: "https://example.org/ana.jpg", alt: "Ana" },
        { name: "Tom Silva", role: "Hospitality" },
      ],
    } as EmailDocument["blocks"][number]]).html;
    expect(html).toContain('src="https://example.org/daniel.jpg"');
    expect(html).toContain('src="https://example.org/ana.jpg"');
    expect(html).toContain(">TS<");
  });
});

describe("pictures of people", () => {
  const fileId = "3b241101-e2bb-4255-8caf-4136c566a962", images = new Map([[fileId, "https://files.example.org/ana.jpg"]]);
  const sign = { id: "b-sign", type: "signoff", name: "Ana", role: "Pastor", imageUrl: "", alt: "" };
  const team = (item: object) => [{ id: "b-team", type: "team", heading: "", items: [{ role: "", imageUrl: "", alt: "", ...item }] }] as EmailDocument["blocks"];
  const valid = (blocks: unknown[]) => emailDocumentSchema.safeParse(doc(blocks as EmailDocument["blocks"])).success;
  const missing = (blocks: unknown[]) => inboxCheck({ subject: "S", preheader: "P", doc: doc(blocks as EmailDocument["blocks"]) }).find((check) => check.id === "imageAlt")?.count;

  it("saves an uploaded signature picture without asking for words the email never carries", () => {
    expect(valid([{ ...sign, fileId }])).toBe(true);
    expect(missing([{ ...sign, fileId }])).toBe(0);
    expect(render([{ ...sign, fileId }] as EmailDocument["blocks"], { images }).html).toContain('src="https://files.example.org/ana.jpg" alt=""');
    // Uploaded before the name is typed: it shows.
    expect(render([{ ...sign, name: "", role: "", fileId }] as EmailDocument["blocks"], { images }).html).toContain("https://files.example.org/ana.jpg");
    expect(render([{ ...sign, name: "", role: "" }] as EmailDocument["blocks"]).html).not.toContain('class="em-letter"');
  });

  it("lets a team member's name describe their picture, and still asks where there is no name", () => {
    expect(valid(team({ name: "Ana", fileId }))).toBe(true);
    expect(missing(team({ name: "Ana", fileId }))).toBe(0);
    expect(render(team({ name: "Ana", fileId }), { images }).html).toContain('src="https://files.example.org/ana.jpg" alt="Ana"');
    expect(valid(team({ name: " ", fileId }))).toBe(false);
    expect(valid([{ id: "b-photos", type: "photos", items: [{ imageUrl: "", fileId, alt: "" }], more: "" }])).toBe(false);
    expect(valid([{ id: "b-image", type: "image", imageUrl: "", fileId, alt: "", linkUrl: "" }])).toBe(false);
  });

  it("marks the place of the initials in the editor only, so a tap there can change the picture", () => {
    expect(render([sign] as EmailDocument["blocks"], { editing: true }).html).toContain("data-face");
    expect(render([sign] as EmailDocument["blocks"]).html).not.toContain("data-face");
  });
});

it("opens the block whose link is missing, whatever its type", () => {
  const words = { id: "b-words", type: "title", text: "Hello" }, offer = { kicker: "", title: "T", line: "", buttonLabel: "Open", url: "http://example.org", imageUrl: "", alt: "" };
  const event = { month: "", day: "", weekday: "", title: "T", line: "", buttonLabel: "Open", url: "http://example.org" };
  const broken = [
    ...["course", "community", "live", "ebook"].map((type) => ({ ...offer, type })),
    { ...event, type: "saveDate" }, { ...event, type: "coming", declineLabel: "", imageUrl: "", alt: "" },
    { type: "place", title: "T", line: "", buttonLabel: "Open", url: "http://example.org" },
    { type: "button", label: "Open", url: "" },
    { type: "sideBySide", title: "T", text: "", buttonLabel: "Open", buttonUrl: "", imageUrl: "", alt: "" },
    { type: "serve", heading: "H", items: [], buttonLabel: "Open", url: "http://example.org" },
    { type: "social", links: [{ label: "Us", url: "" }] },
    { type: "giving", heading: "H", text: "", buttonLabel: "Give", buttonUrl: "" },
  ].map((block) => ({ ...block, id: "b-broken" }));
  for (const block of broken) {
    const blocks = [words, block] as EmailDocument["blocks"];
    expect(inboxCheck({ subject: "S", preheader: "P", doc: doc(blocks) }).find((check) => check.id === "links")?.level, block.type).toBe("fail");
    expect(blockToFix(blocks)?.id, block.type).toBe("b-broken");
  }
  expect(blockToFix([words] as EmailDocument["blocks"])).toBeUndefined();
});

describe("giving goal amounts", () => {
  it.each([["1500", 1500], ["$1,500", 1500], ["1.500 €", 1500], ["1.500.000", 1_500_000], ["1,500,000.50", 1_500_000.5], ["1.500,50 €", 1500.5], ["1 500,5", 1500.5], ["CHF 1'500.00", 1500],
    ["750", 750], ["12.5", 12.5], ["12,50", 12.5], ["0.125", 0.125], ["500.-", 500], ["$100 2026", 100], ["", 0], ["soon", 0]])("reads %s", (typed, value) => { expect(amount(typed)).toBe(value); });

  it.each([["750", "1.500", 50], ["500.000", "1.500.000", 33], ["$6,800", "$10,000", 68], ["1.500", "3000", 50], ["€1.500,50", "€3.001", 50]])("draws %s of %s as %i%%", (raised, goal, share) => {
    const html = render([{ id: "b-give", type: "giving", heading: "Goal", text: "", raised, goal, buttonLabel: "", buttonUrl: "" }] as EmailDocument["blocks"]).html;
    expect(html).toContain(`width="${share}%" height="9"`);
    expect(html).toContain(`>${raised}</strong> of ${goal} on`);
  });
});

describe("the icon of a row where hands are needed", () => {
  const serve = (items: { title: string; detail: string; icon?: string }[]) => ({ id: "b-serve", type: "serve", heading: "A hand", items, buttonLabel: "", url: "" }) as EmailDocument["blocks"][number];
  const glyphs = (html: string) => [...html.matchAll(/icon-([a-z]+)\.png/g)].map((match) => match[1]);
  it("is the one chosen, and the usual one where none was chosen", () => {
    const made = [serve([{ title: "Drivers", detail: "", icon: "car" }, { title: "Children", detail: "" }, { title: "Prayer", detail: "", icon: "heart" }])];
    expect(emailDocumentSchema.safeParse(doc(made)).success).toBe(true);
    expect(glyphs(renderEmail(doc(made), { unsubscribe: "https://example.org/u", assetOrigin: "https://example.org" }).html)).toEqual(["car", "person", "heart"]);
  });
  it("is refused when it is not one of the icons", () => expect(emailDocumentSchema.safeParse(doc([serve([{ title: "A", detail: "", icon: "dragon" }])])).success).toBe(false));
});

describe("a verse of several verses", () => {
  const verse = (length: number) => ({ id: "b-verse", type: "verse", text: "a".repeat(length), reference: "John 3:16", imageUrl: "", alt: "" }) as EmailDocument["blocks"][number];
  it("is held up to 600 characters and no further", () => {
    expect(emailDocumentSchema.safeParse(doc([verse(600)])).success).toBe(true);
    expect(emailDocumentSchema.safeParse(doc([verse(601)])).success).toBe(false);
  });
  it("is set in smaller letters the longer it is, and a short one as before", () => {
    const size = (length: number) => /class="em-verse(?:-long(?: em-verse-longest)?)?"[^>]*?font-size:(\d+)px/.exec(render([verse(length)]).html)![1];
    expect([size(200), size(201), size(401)]).toEqual(["44", "30", "24"]);
  });
});
