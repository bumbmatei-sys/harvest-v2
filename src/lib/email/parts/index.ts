/** Every block of the newsletter email. Adding one is a new file here and a line in this list; nothing else changes. */
import { header } from "./header";
import { hero } from "./hero";
import { letter } from "./text";
import { signoff } from "./signoff";
import { title } from "./title";
import { articles, events, facts, prayer } from "./lists";
import { verse } from "./verse";
import { quote } from "./quote";
import { giving } from "./giving";
import { photos } from "./photos";
import { button } from "./button";
import { social } from "./social";
import { columns, divider, event, footer, image, imageText, spacer, video } from "./older";

import { community, coming, course, ebook, live, place, question, readings, saveDate, serve } from "./app";
import { beforeAfter, notice, numbers, sideBySide, steps, team } from "./more";
export const emailParts = [header, hero, letter, signoff, title, events, facts, verse, articles, giving, photos, quote, prayer, button, social, image, video, imageText, columns, event, divider, spacer, footer, sideBySide, beforeAfter, numbers, steps, notice, team, course, ebook, community, readings, coming, saveDate, place, live, serve, question] as const;
/** What the editor's "Add" offers: the drawn blocks. The header is always there and the footer is the renderer's own. */
export const offeredTypes = ["hero", "text", "signoff", "title", "events", "facts", "verse", "articles", "giving", "photos", "quote", "prayer", "button", "social", "image", "video", "sideBySide", "beforeAfter", "numbers", "steps", "notice", "team", "course", "ebook", "community", "readings", "coming", "saveDate", "place", "live", "serve", "question"] as const;
