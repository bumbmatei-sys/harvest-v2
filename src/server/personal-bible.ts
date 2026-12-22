import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { personalBibleSaved as saved } from "../db/schema";
import { bookByCode } from "../lib/bible/books";
import { HIGHLIGHT_COLORS, type BibleSavedItem } from "../lib/bible/types";
import { withUser } from "./tenancy";

const version = z.string().regex(/^[A-Z0-9]{2,12}$/);
const passage = z.strictObject({ book: z.string(), chapter: z.number().int().min(1), verse: z.number().int().min(1).max(200), endVerse: z.number().int().min(1).max(200).optional() })
  .refine((range) => range.chapter <= (bookByCode(range.book)?.chapters ?? 0) && bookByCode(range.book)?.code === range.book && (range.endVerse ?? range.verse) >= range.verse);
const reflectionText = z.string().trim().min(1).max(5000).refine((value) => value.isWellFormed() && !value.includes("\0"));
const color = z.enum(HIGHLIGHT_COLORS);
const item = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("bookmark"), version, range: passage }),
  z.strictObject({ kind: z.literal("highlight"), version, range: passage, color }),
  z.strictObject({ kind: z.literal("reflection"), version, range: passage, text: reflectionText, id: z.string().max(100).optional() }),
]);
const time = z.iso.datetime({ offset: true });
/** What a device kept before the server did: its own ids are not trusted and are dropped. */
const stored = { id: z.string().max(100), version, range: passage, createdAt: time };
const storedItem = z.discriminatedUnion("kind", [
  z.strictObject({ ...stored, kind: z.literal("bookmark") }),
  z.strictObject({ ...stored, kind: z.literal("highlight"), color }),
  z.strictObject({ ...stored, kind: z.literal("reflection"), text: reflectionText, updatedAt: time }),
]);
/** Each item is judged on its own, so one bad item cannot hold back the rest. */
const upload = z.strictObject({ items: z.array(z.unknown()).max(500) });
const filter = z.strictObject({ version: version.optional(), book: z.string().regex(/^[A-Z0-9]{3}$/).optional(), chapter: z.string().regex(/^[1-9][0-9]{0,2}$/).transform(Number).optional() });

type Row = typeof saved.$inferSelect;
function view(row: Row): BibleSavedItem {
  const base = { id: row.id, version: row.version, createdAt: row.createdAt.toISOString(),
    range: { book: row.book, chapter: row.chapter, verse: row.verse, ...(row.endVerse > row.verse ? { endVerse: row.endVerse } : {}) } };
  if (row.kind === "highlight") return { ...base, kind: "highlight", color: row.color! };
  if (row.kind === "reflection") return { ...base, kind: "reflection", text: row.body!, updatedAt: row.updatedAt.toISOString() };
  return { ...base, kind: "bookmark" };
}
const columns = (value: { version: string; range: z.output<typeof passage> }) => ({ version: value.version, book: value.range.book, chapter: value.range.chapter,
  verse: value.range.verse, endVerse: value.range.endVerse ?? value.range.verse });
const markTarget = { target: [saved.userId, saved.kind, saved.version, saved.book, saved.chapter, saved.verse, saved.endVerse], targetWhere: sql`${saved.kind} <> 'reflection'` };

export async function listBibleSaved(db: Database, userId: string, raw: unknown = {}): Promise<BibleSavedItem[]> {
  const where = filter.parse(raw);
  const rows = await withUser(db, userId, (tx) => tx.select().from(saved).where(and(eq(saved.userId, userId),
    where.version ? eq(saved.version, where.version) : undefined, where.book ? eq(saved.book, where.book) : undefined,
    where.chapter ? eq(saved.chapter, where.chapter) : undefined)).orderBy(desc(saved.createdAt), desc(saved.id)).limit(2000));
  return rows.map(view);
}

/** A bookmark is kept once per passage, a highlight's colour is replaced, a reflection is edited when its id is the person's own. */
export async function saveBibleItem(db: Database, userId: string, raw: unknown): Promise<BibleSavedItem> {
  const input = item.parse(raw), values = { userId, kind: input.kind, ...columns(input) };
  return view(await withUser(db, userId, async (tx) => {
    if (input.kind === "reflection") {
      if (input.id && z.uuid().safeParse(input.id).success) {
        const [edited] = await tx.update(saved).set({ body: input.text, updatedAt: sql`now()` })
          .where(and(eq(saved.userId, userId), eq(saved.id, input.id), eq(saved.kind, "reflection"))).returning();
        if (edited) return edited;
      }
      return (await tx.insert(saved).values({ ...values, body: input.text }).returning())[0];
    }
    const [row] = await tx.insert(saved).values({ ...values, color: input.kind === "highlight" ? input.color : null })
      .onConflictDoUpdate({ ...markTarget, set: input.kind === "highlight" ? { color: input.color, updatedAt: sql`now()` } : { kind: input.kind } }).returning();
    return row;
  }));
}

export async function removeBibleSaved(db: Database, userId: string, raw: unknown) {
  const { id } = z.strictObject({ id: z.uuid() }).parse(raw);
  await withUser(db, userId, (tx) => tx.delete(saved).where(and(eq(saved.userId, userId), eq(saved.id, id))));
  return { id, removed: true };
}

async function uploaded(tx: Transaction, userId: string, value: z.output<typeof storedItem>) {
  const created = new Date(value.createdAt), values = { userId, kind: value.kind, ...columns(value), createdAt: created,
    updatedAt: new Date(value.kind === "reflection" ? value.updatedAt : value.createdAt) };
  if (value.kind !== "reflection") {
    await tx.insert(saved).values({ ...values, color: value.kind === "highlight" ? value.color : null }).onConflictDoNothing();
    return;
  }
  const [same] = await tx.select({ id: saved.id }).from(saved).where(and(eq(saved.userId, userId), eq(saved.kind, "reflection"), eq(saved.version, values.version),
    eq(saved.book, values.book), eq(saved.chapter, values.chapter), eq(saved.verse, values.verse), eq(saved.body, value.text))).limit(1);
  if (!same) await tx.insert(saved).values({ ...values, body: value.text });
}

/** A value the database itself refuses (class 22 data, class 23 constraint), as opposed to a failure worth trying again. */
const refusedValue = (error: unknown) => /^2[23]/.test(String((error as { cause?: { code?: unknown }; code?: unknown }).cause?.code ?? (error as { code?: unknown }).code));

/**
 * The one-time move from a device. Safe to send again: what is already saved is left as it is. Items that cannot be saved are named in `refused`, so
 * the device keeps them and stops sending them.
 */
export async function uploadBibleSaved(db: Database, userId: string, raw: unknown) {
  const { items } = upload.parse(raw), refused: string[] = [];
  let count = 0;
  const refuse = (value: unknown) => { const id = (value as { id?: unknown } | null)?.id; if (typeof id === "string") refused.push(id.slice(0, 100)); };
  await withUser(db, userId, async (tx) => {
    // One upload at a time per person, so a repeated send cannot write a reflection twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`bible-upload:${userId}`}, 0))`);
    for (const value of items) {
      const parsed = storedItem.safeParse(value);
      if (!parsed.success) { refuse(value); continue; }
      try { await tx.transaction((inner) => uploaded(inner, userId, parsed.data)); count++; }
      catch (error) { if (!refusedValue(error)) throw error; refuse(value); }
    }
  });
  return { uploaded: count, refused };
}
