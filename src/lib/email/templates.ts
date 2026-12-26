import { defaultBrand, richParagraphs, type ArtId, type BrandKit, type EmailBlock, type EmailDocument, type AvatarColor, type Row, type RowColor, type RowIcon } from "./blocks";
import { emailColors } from "./email-theme-registry";
import type { RichDoc } from "../rich-text";

export const templateIds = ["weekly-update", "event-invite", "mission-report", "prayer-praise", "sermon-recap", "fundraising-appeal", "welcome", "seasonal-greeting", "digest"] as const;
export type TemplateId = (typeof templateIds)[number];

/** The colour each template is drawn in. A ministry that saved its own colour keeps that. */
const colors: Record<TemplateId, string> = { "weekly-update": emailColors.templateBlue, "event-invite": emailColors.templateGreen, "mission-report": emailColors.templateClay,
  "prayer-praise": emailColors.templateViolet, "sermon-recap": emailColors.templateBlue, "fundraising-appeal": emailColors.templateTeal, "welcome": emailColors.templateGreen,
  "seasonal-greeting": emailColors.templateRed, "digest": emailColors.templateBlue };

const hello = "Hello {{firstName}},";
const doc = (...paragraphs: string[]): RichDoc => richParagraphs(...paragraphs);
const head = (id: string): EmailBlock => ({ id, type: "header", title: "{{ministryName}}", showLogo: true, align: "left" });
const text = (id: string, ...paragraphs: string[]): EmailBlock => ({ id, type: "text", doc: doc(...paragraphs) });
const foot = (id: string): EmailBlock => ({ id, type: "footer", note: "" });
type Hero = Extract<EmailBlock, { type: "hero" }>;
const cover = (id: string, art: ArtId | undefined, heading: string, words: string, extra: Partial<Hero> = {}): EmailBlock =>
  ({ id, type: "hero", imageUrl: "", alt: "", art, heading, text: words, buttonLabel: "", buttonUrl: "", ...extra });
const sign = (id: string, name: string, role: string): EmailBlock => ({ id, type: "signoff", name, role, imageUrl: "", alt: "", color: name.startsWith("Ana") ? "green" : "blue" });
const title = (id: string, words: string): EmailBlock => ({ id, type: "title", text: words });
const day = (when: string, name: string, detail: string): Row => ({ front: "date", day: when, title: name, detail, url: "" });
const tile = (icon: RowIcon, color: RowColor, name: string, detail: string): Row => ({ front: "icon", icon, color, title: name, detail, url: "" });
const story = (art: ArtId, name: string, detail: string): Row => ({ front: "picture", art, title: name, detail, url: "" });
const plain = (name: string): Row => ({ front: "none", title: name });
const rows = (id: string, ...items: Row[]): EmailBlock => ({ id, type: "events", items });
const facts = (id: string, ...items: Row[]): EmailBlock => ({ id, type: "facts", items });
const articles = (id: string, ...items: Row[]): EmailBlock => ({ id, type: "articles", items });
const prayer = (id: string, ...items: string[]): EmailBlock => ({ id, type: "prayer", items: items.map(plain) });
const verse = (id: string, words: string, reference: string, art: ArtId = "verse", tall = false): EmailBlock => ({ id, type: "verse", text: words, reference, imageUrl: "", alt: "", art, ...(tall ? { tall } : {}) });
const quote = (id: string, words: string, cite: string, role: string, color: AvatarColor = "clay"): EmailBlock => ({ id, type: "quote", text: words, cite, role, color });
const button = (id: string, label: string): EmailBlock => ({ id, type: "button", label, url: "" });
const social = (id: string): EmailBlock => ({ id, type: "social", links: ["Website", "Instagram", "YouTube", "Facebook"].map((label) => ({ label, url: "" })) });

// The nine drawn emails (docs/design/reference/newsletter/email), with their example words. Bible text is the King James Version.
const blocksFor: Record<TemplateId, () => EmailBlock[]> = {
  "weekly-update": () => [head("wu-head"),
    cover("wu-hero", "fields", "A new year, begun together", "What is coming this week, a story from the harbor kitchen, and a verse to carry with you."),
    text("wu-intro", hello, "On Christmas Eve the hall was so full that we ran out of chairs, and nobody minded. Thank you for making room for each other.", "This Sunday we look ahead. Come as you are, and bring someone who should not start the year alone."),
    sign("wu-sign", "Daniel Park", "Pastor"),
    title("wu-week", "This week"),
    rows("wu-events", day("Sun 27", "Sunday service", "10:00 AM, Main hall"), day("Thu 31", "New Year prayer", "9:00 PM, Chapel"), day("Sat 2", "Youth night", "7:00 PM, Harbor room")),
    verse("wu-verse", "Behold, I make all things new.", "Revelation 21:5"),
    title("wu-read", "Worth reading"),
    articles("wu-articles", story("thumb-growth", "How the harbor kitchen feeds 80 families", "4 min read"), story("thumb-hills", "Five quiet ways to start your year", "3 min read")),
    { id: "wu-give", type: "giving", heading: "Winter shelter", text: "", raised: "$6,800", goal: "$10,000", buttonLabel: "Give", buttonUrl: "" },
    social("wu-social"), foot("wu-foot")],
  "event-invite": () => [head("ei-head"),
    cover("ei-hero", "growth", "A table for everyone", "One long table, warm food and songs we all know. Come hungry and stay late.", { align: "center", kicker: "You’re invited, {{firstName}}", buttonLabel: "I’m coming" }),
    facts("ei-facts", day("Sat 9", "Saturday, January 9", "6:00 to 9:00 PM"), tile("pin", "teal", "{{ministryName}}", "12 Quay Street, Main hall"), tile("person", "blue", "Children are welcome", "Games and supper next door")),
    text("ei-body", "Bring a dish if you can, or just bring yourself. If you need a lift, tell us and we will find you one."),
    sign("ei-sign", "Ana Mendes", "Hospitality team"),
    social("ei-social"), foot("ei-foot")],
  "mission-report": () => [head("mr-head"),
    cover("mr-hero", "seedling", "Ten days in the hills", "We came to plant one garden. By the last evening there were four, and the whole village was carrying water.", { style: "open", kicker: "Mission report" }),
    text("mr-text", "Your gifts paid for the seeds, the tools and the truck that got us there."),
    { id: "mr-photos", type: "photos", items: [{ imageUrl: "", alt: "", art: "wheat" }, { imageUrl: "", alt: "", art: "dunes" }, { imageUrl: "", alt: "", art: "hills" }], more: "+18" },
    quote("mr-quote", "Now my children ask when the beans will be ready. Every single morning.", "Ruth Cole", "Village teacher"),
    button("mr-button", "See the whole story"),
    title("mr-pray-title", "Please pray for"),
    prayer("mr-pray", "Rain in the next two weeks", "The four families who tend the gardens", "Our next team, leaving in March"),
    social("mr-social"), foot("mr-foot")],
  "prayer-praise": () => [head("pp-head"),
    cover("pp-hero", "dawn", "Pray with us this week", "You prayed for the Cole family in the fall. Last Sunday they walked in together, all five of them.", { style: "open", kicker: "Prayer letter" }),
    text("pp-intro", "Here is what we thank God for, and what we bring to him this week."),
    title("pp-answered-title", "Answered"),
    facts("pp-answered", tile("check", "green", "The roof is paid for", "Thank you, every one of you"), tile("check", "green", "Ruth is home from the hospital", "Resting, and walking a little")),
    title("pp-pray-title", "Please pray for"),
    prayer("pp-pray", "Wisdom for our leaders on Thursday", "The families who lost work this month", "Our team, leaving in March"),
    verse("pp-verse", "Pray without ceasing.", "1 Thessalonians 5:17"),
    text("pp-ask", "Is there something we can pray for with you? Only our prayer team reads it."),
    sign("pp-sign", "Ana Mendes", "Prayer team"),
    button("pp-button", "Share a prayer request"),
    social("pp-social"), foot("pp-foot")],
  "sermon-recap": () => [head("sr-head"),
    cover("sr-hero", "growth", "Light for the next step", "We rarely see the whole road. Daniel on trusting God with the part we can see.", { kicker: "Sunday’s message", buttonLabel: "Watch the message", play: true, length: "32 min" }),
    title("sr-keep-title", "Three things to keep"),
    prayer("sr-keep", "A lamp lights the next step, not the whole road", "Small obedience is still obedience", "Nobody walks it alone"),
    verse("sr-verse", "Thy word is a lamp unto my feet, and a light unto my path.", "Psalm 119:105", "verse-green"),
    title("sr-group-title", "For your group"),
    quote("sr-quote", "What is the one step you already know about, and who could walk it with you?", "Daniel Park", "Pastor", "blue"),
    title("sr-next-title", "Next Sunday"),
    rows("sr-next", day("Sun 3", "Sunday service", "10:00 AM, Main hall")),
    social("sr-social"), foot("sr-foot")],
  "fundraising-appeal": () => [head("fa-head"),
    cover("fa-hero", "seedling", "Help us open the kitchen", "Eighty families eat with us every week. A second stove would make it one hundred and sixty."),
    { id: "fa-give", type: "giving", heading: "Harbor kitchen", text: "", raised: "$18,500", goal: "$25,000", buttonLabel: "Give", buttonUrl: "" },
    text("fa-story", hello, "In October we said we could not feed one more family. You heard that, and three quarters of the money is already here."),
    sign("fa-sign", "Daniel Park", "Pastor"),
    title("fa-does-title", "What your gift does"),
    facts("fa-does", tile("bowl", "orange", "$25", "Warm meals for a family, one week"), tile("box", "teal", "$60", "Groceries to take home, one month"), tile("home", "blue", "$250", "A share in the new stove")),
    quote("fa-quote", "I came for the soup. I stayed because somebody knew my name.", "Tom Wells", "Kitchen guest, now a volunteer"),
    verse("fa-verse", "God loveth a cheerful giver.", "2 Corinthians 9:7", "verse-warm"),
    social("fa-social"), foot("fa-foot")],
  "welcome": () => [head("wl-head"),
    cover("wl-hero", "wheat", "Welcome, {{firstName}}", "We are so glad you came. Here is all you need for your first weeks with us.", { align: "center", buttonLabel: "Plan your visit" }),
    title("wl-first-title", "Your first Sunday"),
    facts("wl-first", day("Sun 10", "Sunday service", "10:00 AM, coffee from 9:30"), tile("pin", "teal", "{{ministryName}}", "12 Quay Street, parking at the back"), tile("person", "blue", "Bringing children?", "Their own program, next door")),
    text("wl-body", "You do not need to know anyone, or anything. Look for me at the door, I will be the one with the blue scarf."),
    sign("wl-sign", "Ana Mendes", "Welcome team"),
    title("wl-next-title", "Whenever you’re ready"),
    facts("wl-next", tile("people", "violet", "Find a small group", "Eleven groups to choose from"), tile("heart", "orange", "Serve with us", "Try it once, no promise needed"), tile("book", "green", "Read the Bible with us", "A short plan, a few minutes a day")),
    social("wl-social"), foot("wl-foot")],
  "seasonal-greeting": () => [head("sg-head"),
    verse("sg-verse", "For unto us a child is born, unto us a son is given.", "Isaiah 9:6", "night", true),
    cover("sg-hero", undefined, "Come home for Christmas", "Three evenings, one old story, and a seat kept for you.", { style: "open" }),
    rows("sg-events", day("Sun 20", "Carols by the water", "5:00 PM, Quay Street"), day("Thu 24", "Candlelight service", "6:00 PM, Main hall"), day("Fri 25", "Christmas morning", "10:00 AM, Main hall")),
    button("sg-button", "Save your seat"),
    text("sg-body", "Nobody should be alone on Christmas Day. If you would be, or know someone who would, there is a place at our table."),
    sign("sg-sign", "Daniel Park", "Pastor"),
    social("sg-social"), foot("sg-foot")],
  "digest": () => [head("dg-head"),
    cover("dg-title", undefined, "The week in brief", "", { style: "open", kicker: "Four stories, five minutes" }),
    cover("dg-story", "story", "Two hundred meals by noon", "What happened when the whole youth group took over the kitchen.", { style: "story" }),
    articles("dg-articles", story("thumb-seedling", "The garden team is back", "3 min read"), story("thumb-hills", "Why we still sing the old songs", "4 min read"), story("thumb-fields", "Harvest supper in pictures", "18 pictures")),
    title("dg-next", "Coming up"),
    rows("dg-events", day("Sun 10", "Sunday service", "10:00 AM, Main hall"), day("Wed 13", "Prayer evening", "7:00 PM, Chapel"), day("Fri 15", "Youth retreat", "Sign up until Monday")),
    button("dg-button", "Read more on our page"),
    social("dg-social"), foot("dg-foot")],
};

export function templateDocument(id: TemplateId, brand: BrandKit = defaultBrand): EmailDocument {
  // A colour the ministry never chose gives way to the template's own.
  return { version: 2, brand: brand.primary === defaultBrand.primary ? { ...brand, primary: colors[id] } : brand, blocks: blocksFor[id]() };
}

/** An empty email: header, one paragraph and a sign-off. */
export function blankDocument(brand: BrandKit = defaultBrand): EmailDocument {
  return { version: 2, brand, blocks: [head("bl-head"), text("bl-text", hello, ""), foot("bl-foot")] };
}
