/**
 * The sales page's words and their saving, held by the course or product editor: the drawer they are typed in comes and goes, and a save must be able to
 * finish, fail or be tried again without it. Saves run one after another, each on the version the one before it got, and one whose answer was lost is
 * recognized as this editor's own (the same check as the newsletter and forms editors, hooks/use-autosave).
 */
import { ownSave, unanswered } from "@/hooks/use-autosave";
import { centsToInput, landingBody, landingInput, saleProblem, toCents, type LandingCurrency } from "@/lib/catalog-landing";
import { sameJson } from "@/lib/same-json";
import type { RequestResult } from "@/hooks/use-request";
import type { SalesLanding } from "@/components/catalog/sales-page-editor";
import { keepUnpublished, unpublished } from "@/components/catalog/unpublished-sales";

/** Everything the screen holds, as typed. */
export type SalesFields = { landing: SalesLanding; price: string; currency: LandingCurrency; sale: string; starts: string; ends: string };
export type SalesFailure = { problem?: string; error?: string; reason?: string };
export type SalesState = { fields: SalesFields; /** Each change counts; `saved` is the last one the server holds. */ edits: number; saved: number; saving: boolean; failure: SalesFailure | null; /** The editor is on screen. */ open: boolean;
  /** Unpublished words from an earlier version of a live page, offered and never put back by themselves. */ older: SalesFields | null; /** The device could not keep a live page's words: the screen holds the only copy. */ onlyHere: boolean };

const localInput = (value: string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value), pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
/** A datetime-local value (the owner's own time) as an instant, or null. */
const iso = (local: string) => { const ms = local ? Date.parse(local) : NaN; return Number.isNaN(ms) ? null : new Date(ms).toISOString(); };
export const salesFields = (from: SalesLanding): SalesFields => ({ landing: from, price: centsToInput(from.price?.cents), currency: from.price?.currency ?? "USD", sale: centsToInput(from.sale?.cents),
  starts: localInput(from.sale?.startsAt), ends: localInput(from.sale?.endsAt) });
/** A question with no answer, or an answer with no question: only the screen holds it. */
export const halfRow = (row: { question: string; answer: string }) => Boolean(row.question.trim()) !== Boolean(row.answer.trim());

/** What the fields ask the server to store, or why they cannot be sent. */
function asked(fields: SalesFields) {
  const priceCents = fields.price.trim() ? toCents(fields.price) : null, saleCents = fields.sale.trim() ? toCents(fields.sale) : null;
  if ((fields.price.trim() && priceCents === null) || (fields.sale.trim() && saleCents === null)) return { problem: "amount" } as const;
  const price = priceCents ? { cents: priceCents, currency: fields.currency } : null;
  const sale = saleCents ? { cents: saleCents, startsAt: iso(fields.starts) ?? new Date().toISOString(), endsAt: iso(fields.ends) ?? "" } : null;
  const problem = saleProblem({ price, sale }, Date.now());
  if (problem) return { problem } as const;
  const rest: SalesLanding = { ...fields.landing };
  delete rest.sampleFileIds; delete rest.sampleSourceId;
  return { body: { ...rest, price, sale, included: rest.included.map((item) => item.trim()).filter(Boolean), faq: rest.faq.filter((row) => row.question.trim() && row.answer.trim()) } };
}
/** The stored page holds what `text` (a request body) asked for, read the way the server reads it. */
function holds(stored: SalesLanding, text: string) {
  const sent = JSON.parse(text) as SalesLanding;
  const read = (value: SalesLanding) => {
    const parsed = landingInput.safeParse({ version: 0, subtitle: value.subtitle, body: value.body, included: value.included, aboutHeading: value.aboutHeading, aboutBody: value.aboutBody,
      aboutPhotoId: value.aboutPhotoId, faq: value.faq, ctaQuote: value.ctaQuote, ctaLabel: value.ctaLabel, price: value.price, sale: value.sale });
    return parsed.success ? { ...parsed.data, body: parsed.data.body === null ? null : landingBody(parsed.data.body) } : null;
  };
  const a = read(stored), b = read(sent);
  return a !== null && b !== null && sameJson(a, b) && (!sent.sampleFileIds || sameJson(stored.sampleFileIds ?? [], sent.sampleFileIds));
}

/**
 * `device` names where a live item's unpublished words are kept. While the item is live (`live`), nothing is sent but on "Publish changes"; its words wait
 * on the device. Words written on the page as it is now come straight back; older ones are offered.
 */
export function createSalesSaver(initial: SalesLanding, device: { tenant: string; item: string; live: boolean }, server: {
  send: (body: unknown, keepalive: boolean) => Promise<RequestResult<{ version: number }>>;
  read: () => Promise<SalesLanding | null>;
}) {
  const waitingHere = device.live && typeof window !== "undefined" ? unpublished<SalesFields>(device.tenant, device.item) : null;
  const restored = waitingHere && waitingHere.version === initial.version ? waitingHere.fields : null;
  let live = device.live;
  let state: SalesState = { fields: restored ?? salesFields(initial), edits: restored ? 1 : 0, saved: 0, saving: false, failure: null, open: false,
    older: restored ? waitingHere?.older ?? null : waitingHere?.fields ?? null, onlyHere: false };
  let stored = initial, running: Promise<unknown> = Promise.resolve(), waiting = 0;
  // A use of the "Look inside" switch that is not saved yet. Nothing else sends the pictures, so other saves never depend on them.
  let picked: string[] | null = null, sent: string[] = [];
  const listeners = new Set<() => void>();
  const dirty = () => state.edits !== state.saved;
  /** A live page's words are written down with every change; stored or discarded, they are forgotten. Words still on offer are never written over. */
  function keep() {
    if (!live && !state.older) return keepUnpublished(device.tenant, device.item, null);
    if (dirty()) return keepUnpublished<SalesFields>(device.tenant, device.item, { version: stored.version, fields: state.fields, ...(state.older ? { older: state.older } : {}) });
    // Alone, under no page's version.
    return keepUnpublished<SalesFields>(device.tenant, device.item, state.older ? { version: -1, fields: state.older } : null);
  }
  const set = (next: Partial<SalesState>) => {
    state = { ...state, ...next };
    if ("fields" in next || "saved" in next || "older" in next) state.onlyHere = !keep() && live;
    listeners.forEach((listener) => listener());
  };

  async function store(keepalive: boolean): Promise<boolean> {
    if (!dirty()) return true;
    const fields = state.fields, at = state.edits, sample = picked, next = asked(fields);
    if (!next.body) { set({ failure: { problem: next.problem } }); return false; }
    const body = { ...next.body, version: stored.version, ...(sample ? { sampleFileIds: sample } : {}) };
    const result = await server.send(body, keepalive);
    if (result.ok) {
      sent = [];
      stored = { ...body, version: result.data.version, sampleFileIds: sample ?? stored.sampleFileIds, sampleSourceId: fields.landing.sampleSourceId };
      if (picked === sample) picked = null;
      set({ saved: at, failure: null });
      return true;
    }
    const text = JSON.stringify(body);
    if (unanswered(result.status)) sent.push(text);
    if (result.status === 409) {
      const own = await ownSave(sent, server.read, holds);
      // Ours after all: the screen's words go on top of it.
      if (own) { sent = []; stored = own.stored; return store(keepalive); }
    }
    const reason = String(result.details?.reason ?? "");
    if (reason === "sample") {
      picked = null;
      set({ fields: { ...state.fields, landing: { ...state.fields.landing, sampleFileIds: stored.sampleFileIds, sampleSourceId: stored.sampleSourceId } } });
    }
    set({ failure: { error: result.error, reason } });
    return false;
  }

  /** True once everything on the screen as it stands now is stored. */
  function save(keepalive = false): Promise<boolean> {
    if (!dirty()) return Promise.resolve(true);
    waiting++; set({ saving: true });
    const done = running.then(() => store(keepalive)).finally(() => { waiting--; set({ saving: waiting > 0 }); });
    running = done.catch(() => undefined);
    return done;
  }

  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    state: () => state,
    dirty,
    /** Published or taken back to draft while the editor is open. */
    setLive(next: boolean) { if (next !== live) { live = next; set({ fields: state.fields }); } },
    /** Puts the older words on the screen, as changes not yet published. */
    showOlder() { const older = state.older; if (older) set({ fields: { ...older, landing: { ...older.landing, version: stored.version } }, older: null, edits: state.edits + 1, failure: null }); },
    forgetOlder() { set({ older: null }); },
    /** The page as the server last gave it. */
    stored: () => stored,
    edit(change: (fields: SalesFields) => SalesFields, sample?: string[]) {
      if (sample) picked = sample;
      set({ fields: change(state.fields), edits: state.edits + 1 });
    },
    live: () => live,
    /**
     * The person was asked and let the unsaved words go: the screen is the stored page again. A save already on its way cannot be called back and will store
     * them, so the old page is then a change of its own, sent after it, and only its success is "Saved".
     */
    discard() {
      const back = salesFields(stored);
      if (!waiting) { picked = null; set({ fields: back, saved: state.edits, failure: null }); return; }
      // Pictures on their way are put back too.
      if (picked) picked = stored.sampleFileIds ?? [];
      set({ fields: back, edits: state.edits + 1, failure: null });
      void save();
    },
    save,
    /** The editor says when it is on screen; the return value says when it is gone. */
    opened() { set({ open: true }); return () => set({ open: false }); },
  };
}
export type SalesSaver = ReturnType<typeof createSalesSaver>;
