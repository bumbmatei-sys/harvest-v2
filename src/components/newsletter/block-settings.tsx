"use client";
import { useId, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { BookOpen, Calendar, Car, Check, Clock, Heart, Home, MapPin, Package, Plus, Soup, User, Users, X, type LucideIcon } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { readDay, rowColours } from "@/lib/email/rows";
import { emailColors } from "@/lib/email/email-theme-registry";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/rich-text/lazy-rich-text-editor";
import { ImagePicker } from "@/components/newsletter/image-picker";
import { RowList } from "@/components/newsletter/editor/row-list";
import { GoesTo } from "@/components/newsletter/editor/goes-to";
import { fit, maxLength } from "@/lib/email/limits";
import { blockPictures, httpsUrl, partOf, pictureNeedsAlt, type ArtId, type EmailBlock, type RowColor, type RowIcon } from "@/lib/email/blocks";
import type { Field } from "@/lib/email/parts/define";
import { serveMark } from "@/lib/email/parts/app";

// The Bible's book list is fetched only when someone asks for it.
const PassagePicker = dynamic(() => import("@/components/newsletter/editor/passage-picker").then((module) => module.PassagePicker), { ssr: false });
const rowGlyphs: Record<RowIcon, LucideIcon> = { check: Check, pin: MapPin, person: User, people: Users, heart: Heart, book: BookOpen, bowl: Soup, box: Package, home: Home, clock: Clock, car: Car, calendar: Calendar };
function RowGlyph({ icon }: { icon: RowIcon }) {
  const Glyph = rowGlyphs[icon];
  return <Glyph aria-hidden="true" className="size-5" />;
}
const merge = ["{{firstName}}", "{{ministryName}}"];
type ListRow = string | { name?: string; role?: string; number?: string; meaning?: string; front?: string; day?: string; icon?: RowIcon; color?: RowColor; art?: ArtId; fileId?: string; imageUrl?: string; title?: string; detail?: string; passage?: string };
/** What stands in front of a row, as the email draws it. */
function RowFront({ item, tenantId, circular = false }: { item: ListRow; tenantId?: string; circular?: boolean }) {
  if (typeof item === "string") return null;
  const box = "grid h-[52px] w-12 shrink-0 place-items-center overflow-hidden rounded-[14px] text-center";
  if (item.front === "date") { const { day, weekday } = readDay(item.day ?? "");
    return <span aria-hidden="true" className={box} style={{ background: emailColors.day, color: emailColors.white }}><span className="leading-tight font-bold uppercase">{weekday && <span className="block text-xs">{weekday}</span>}<span className="block text-xl">{day}</span></span></span>; }
  if (item.front === "icon") return <span aria-hidden="true" className={box} style={{ background: rowColours[item.color ?? "teal"], color: emailColors.white }}><RowGlyph icon={item.icon ?? "check"} /></span>;
  // Team members have their own optional circular picture independent of `front`.
  if (circular && (item.fileId || item.imageUrl)) {
    const picture = item.fileId && tenantId ? `/api/files/public/${tenantId}/${item.fileId}` : item.imageUrl || "";
    // eslint-disable-next-line @next/next/no-img-element -- the team member's own picture, shown small
    return picture ? <img src={picture} alt="" className="size-12 shrink-0 rounded-full object-cover" /> : null;
  }
  if (item.front !== "picture") return null;
  const picture = item.fileId && tenantId ? `/api/files/public/${tenantId}/${item.fileId}` : item.imageUrl || (item.art ? `/email/${item.art}.jpg` : "");
  // eslint-disable-next-line @next/next/no-img-element -- the row's own picture, shown small
  return picture ? <img src={picture} alt="" className="h-[52px] w-12 shrink-0 rounded-[14px] object-cover" /> : null;
}
/** What the options call a field, where the drawing's word differs from the one beside the text in the email. */
const optionNames: Record<string, string> = { heading: "blockTitle", buttonLabel: "buttonText", buttonUrl: "goesTo", declineLabel: "declineText", linkUrl: "goesTo", url: "goesTo" };

/** The picture card's layouts, each drawn small, and the values the block keeps for them. */
const layouts = [["left", { style: "card", align: "left" }], ["centered", { style: "card", align: "center" }], ["wide", { style: "open" }], ["over", { style: "over", align: "left" }], ["none", { style: "plain" }]] as const;
function layoutOf(block: { style?: string; align?: string }) {
  if (block.style === "story") return "";
  return block.style === "open" ? "wide" : block.style === "over" ? "over" : block.style === "plain" ? "none" : block.align === "center" ? "centered" : "left";
}
function LayoutPicture({ name, picture }: { name: (typeof layouts)[number][0]; picture: string }) {
  const bar = (more: string) => <span className={cn("block h-1.5 shrink-0 rounded-full bg-foreground/70", more)} />;
  const thin = (more = "") => <span className={cn("block h-1 w-4/5 shrink-0 rounded-full bg-foreground/35", more)} />;
  // eslint-disable-next-line @next/next/no-img-element -- the block's own picture, shown small
  const image = (more: string) => <img src={picture} alt="" className={cn("block w-full max-w-none shrink-0 rounded-[5px] object-cover", more)} />;
  return <span aria-hidden="true" className="relative flex h-[84px] w-full flex-col gap-1.5 overflow-hidden rounded-xl bg-muted p-2 group-data-[state=on]/ly:ring-[2.5px] group-data-[state=on]/ly:ring-[var(--hv-blue)]">
    {name === "none" ? <>{bar("mt-6 w-full")}{bar("w-2/3")}{thin()}</>
      : name === "over" ? <>{image("h-full")}<span className="absolute inset-x-3.5 bottom-3.5 space-y-1.5"><span className="block h-1.5 w-full rounded-full" style={{ background: emailColors.white }} /><span className="block h-1 w-1/2 rounded-full" style={{ background: emailColors.white }} /></span></>
        : <>{image(name === "wide" ? "-mx-2 -mt-2 h-10 w-[calc(100%+1rem)] rounded-none" : "h-9")}{bar(name === "wide" ? "w-full" : name === "centered" ? "w-2/3 self-center" : "w-2/3")}{thin(name === "centered" ? "self-center" : "")}</>}
  </span>;
}

/** Settings for the selected block: a small descriptor table drives every block type, so there is one form, not thirteen. */
export function BlockSettings({ block, onChange, tenantId, suggestions, bare, onRowOpen, ministryName, origin }: { /** The app's public address, where its forms open. */ origin?: string; block: EmailBlock; onChange: (patch: Record<string, unknown>, key?: string) => void; tenantId: string; suggestions: boolean;
  /** Shown in place of its tag in a list's lines. */ ministryName?: string;
  /** In a drawer or panel that has its own title: no line above the fields. */ bare?: boolean;
  /** A row of a list is open, with the way back to all rows; null when none is. */ onRowOpen?: (back: (() => void) | null) => void }) {
  const t = useTranslations("NewsletterCampaigns.fields"), e = useTranslations("NewsletterCampaigns.editor"), uid = useId();
  /** Which field the Bible is open for: the verse block's, or a reading row's. */
  const [passage, setPassage] = useState<"verse" | number | null>(null);
  const fromBible = (open: "verse" | number) => <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => setPassage(open)} data-from-bible=""><BookOpen aria-hidden="true" />{t("chooseBible")}</Button>;
  const record = block as unknown as Record<string, unknown>;
  // A merge tag reads as its name in a field, and is kept as the tag.
  const tags = ["firstName", "ministryName"] as const;
  const named = (value: string) => tags.reduce((text, tag) => text.split(`{{${tag}}}`).join(`[${e(tag)}]`), value);
  const read = (value: string) => ministryName ? named(value.split("{{ministryName}}").join(ministryName)) : named(value);
  const coded = (value: string) => tags.reduce((text, tag) => text.split(`[${e(tag)}]`).join(`{{${tag}}}`), value);
  const part = partOf(block.type), fields = part.fields;
  const insert = (key: string, token: string) => { const next = String(record[key] ?? "") + token;
    // A tag that would not fit is not added.
    if (next.length <= (maxLength(block.type, key) ?? next.length)) onChange({ [key]: next }, `${block.id}-${key}`); };
  /** A choice from a short list, as buttons; nothing is pressed while none is chosen. */
  const choice = (id: string, key: string, options: readonly string[], value: unknown, set: (value: string) => void) => <div key={key} className="space-y-2"><span id={id} className="text-sm font-medium">{t(key)}</span>
    <ToggleGroup type="single" aria-labelledby={id} value={String(value ?? "")} onValueChange={(v) => { if (v) set(v); }} spacing={1} className="flex w-full flex-wrap justify-start">
      {options.map((o) => <ToggleGroupItem key={o} value={o} className="min-h-11 min-w-11 flex-1 rounded-full border data-[state=on]:border-primary">{t(`options.${o}`)}</ToggleGroupItem>)}
    </ToggleGroup></div>;
  /** What stands in front of a row, or beside a notice: chosen by looking at it. */
  const drawn = (id: string, key: "front" | "icon" | "color", options: readonly string[], value: string, colour: RowColor, set: (value: string) => void) => <div key={key} className="space-y-2"><span id={id} className="text-sm font-semibold">{t(key)}</span>
    <ToggleGroup type="single" aria-labelledby={id} value={value} onValueChange={(v) => { if (v) set(v); }} spacing={key === "front" ? 0 : 1}
      className={key === "front" ? "grid w-full grid-cols-4 rounded-3xl bg-muted p-1" : key === "icon" ? "grid w-full grid-cols-6 gap-2" : "grid w-full grid-cols-7 gap-0"}>
      {options.map((option) => { const on = value === option;
        return <ToggleGroupItem key={option} value={option} aria-label={t(`options.${option}`)} data-form-plain=""
          className={cn("before:hidden w-full min-w-0", key === "front" ? "min-h-11 rounded-full! text-muted-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-soft" : key === "icon" ? "h-[52px]! rounded-2xl! bg-muted data-[state=on]:ring-[2.5px] data-[state=on]:ring-[var(--hv-blue)] data-[state=on]:ring-offset-2 data-[state=on]:ring-offset-background" : "h-11! rounded-full! bg-transparent p-0 data-[state=on]:bg-transparent")}
          style={key === "icon" && on ? { background: rowColours[colour], color: emailColors.white } : undefined}>
          {key === "front" ? t(`options.${option}`) : key === "icon" ? <RowGlyph icon={option as RowIcon} /> : <span aria-hidden="true" className={cn("block size-9 rounded-full", on && "ring-2 ring-foreground ring-offset-2 ring-offset-background")} style={{ background: rowColours[option as RowColor] }} />}
        </ToggleGroupItem>; })}
    </ToggleGroup></div>;
  const serve = block.type === "serve";
  const hero = block.type === "hero", hasSwitch = hero || block.type === "giving", buttonOff = record.noButton === true || !String(record.buttonLabel ?? "").trim(), hasArt = fields.some(([name]) => name === "art");
  const field = ([key, kind]: Field) => {
    const id = `${uid}-${key}`, value = record[key];
    // The layout pictures stand for style and alignment, and the ready pictures are chosen with the picture.
    if ((hero && (key === "style" || key === "align")) || key === "art") return null;
    if (hero && (key === "play" || key === "length") && record.play === undefined) return null;
    if (hasSwitch && buttonOff && (key === "buttonLabel" || key === "buttonUrl")) return null;
    if (kind === "picture") return <ImagePicker key={key} row tenantId={tenantId} id={id} label={t(block.type === "video" ? "thumbnail" : "picture")} urlKey={key} url={String(value ?? "")}
      fileId={record.fileId as string | undefined} alt={String(record.alt ?? "")} decorative={record.decorative === true} onChange={(patch, k) => onChange(patch, k ? `${block.id}-${k}` : undefined)}
      art={record.art as ArtId | undefined} onArt={hasArt ? (art) => onChange({ art, fileId: undefined, [key]: "" }) : undefined}
      videoUrl={block.type === "video" ? block.videoUrl : undefined} suggestions={suggestions} needsAlt={blockPictures(block).some((one) => pictureNeedsAlt(one, block.type === "image"))} described={block.type !== "signoff"} />;
    if (kind === "switch") return <Label key={key} htmlFor={id} className="flex min-h-11 items-center justify-between gap-3">{t(key)}<Switch id={id} checked={value === true} onCheckedChange={(v) => onChange({ [key]: v })} /></Label>;
    if (typeof kind === "object" && key === "icon") return drawn(id, key, kind.select, String(value ?? ""), "teal", (v) => onChange({ [key]: v }));
    if (typeof kind === "object") return choice(id, key, kind.select, value, (v) => onChange({ [key]: v }));
    if (kind === "url" && (key === "buttonUrl" || key === "linkUrl" || key === "url")) return <div key={key} className="space-y-2"><GoesTo tenantId={tenantId} origin={origin} id={id} label={t("goesTo")} value={String(value ?? "")} onChange={(v) => onChange({ [key]: v }, `${block.id}-${key}`)} />
      {key === "buttonUrl" && unsent && <p className="text-sm text-muted-foreground" role="status">{t("needsLink")}</p>}</div>;
    const invalid = kind === "url" && typeof value === "string" && value !== "" && !httpsUrl(value);
    return <div key={key} className="space-y-2">
      <div className="flex items-center justify-between gap-2"><Label htmlFor={id}>{t(optionNames[key] ?? key)}</Label>
        {kind === "area" && <span className="flex gap-1">{merge.map((token) => <Button key={token} type="button" variant="ghost" size="sm" className="min-h-11 px-0.5 text-xs hover:bg-transparent" aria-label={e("insertField", { field: e(token === merge[0] ? "firstName" : "ministryName") })} onClick={() => insert(key, token)}><span className="rounded-full bg-muted px-2.5 py-1">{e(token === merge[0] ? "firstName" : "ministryName")}</span></Button>)}</span>}</div>
      {kind === "area" ? <Textarea id={id} rows={3} maxLength={maxLength(block.type, key)} value={named(String(value ?? ""))} onChange={(ev) => onChange({ [key]: fit(String(value ?? ""), coded(ev.target.value), maxLength(block.type, key)).value }, `${block.id}-${key}`)} />
        : <Input id={id} className="min-h-11" placeholder={key === "kicker" ? t("optional") : undefined} inputMode={kind === "url" ? "url" : undefined} maxLength={maxLength(block.type, key)} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} value={named(String(value ?? ""))} onChange={(ev) => onChange({ [key]: fit(String(value ?? ""), coded(ev.target.value), maxLength(block.type, key)).value }, `${block.id}-${key}`)} />}
      {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{t("invalidLink")}</p>}
    </div>;
  };
  // Off leaves the button's words and address as typed; the email just has no button.
  const buttonSwitch = <Label key="button-switch" htmlFor={`${uid}-button`} className="flex min-h-11 items-center justify-between gap-3">{t("button")}
    <Switch id={`${uid}-button`} checked={!buttonOff} onCheckedChange={(on) => onChange(on ? { noButton: undefined, buttonLabel: String(record.buttonLabel ?? "").trim() || t("buttonDefault") } : { noButton: true })} /></Label>;
  const unsent = hasSwitch && !buttonOff && !httpsUrl(String(record.buttonUrl ?? ""));
  const layout = block.type === "hero" && <div className="space-y-2"><span id={`${uid}-layout`} className="text-sm font-medium">{t("style")}</span>
    <ToggleGroup type="single" aria-labelledby={`${uid}-layout`} value={layoutOf(block)} spacing={1} className="grid w-full grid-cols-5 items-start"
      onValueChange={(v) => { const found = layouts.find(([name]) => name === v); if (found) onChange(found[1]); }}>
      {layouts.map(([name]) => <ToggleGroupItem key={name} value={name} data-layout={name} data-form-plain="" className="group/ly before:hidden h-auto! min-h-11 w-full min-w-0 flex-col justify-start gap-1.5 rounded-xl p-0.5 text-xs font-normal data-[state=on]:bg-transparent">
        <LayoutPicture name={name} picture={block.fileId ? `/api/files/public/${tenantId}/${block.fileId}` : block.imageUrl || `/email/${block.art ?? "wheat"}.jpg`} />
        <span className="w-full text-center leading-tight whitespace-normal">{t(`layouts.${name}`)}</span></ToggleGroupItem>)}
    </ToggleGroup></div>;
  const shownFields = fields.flatMap((one) => one[0] === "buttonLabel" && hasSwitch ? [buttonSwitch, field(one)] : [field(one)]);
  /** Rows that are pictures are set where they stand, one under the other. */
  const pictureRows = block.type === "photos" || block.type === "beforeAfter";
  const teamRows = block.type === "team";
  const rows = part.rows, items = (record.items ?? []) as unknown[];
  const rowArtField = rows?.fields.find(([name]) => name === "art");
  const rowArtOptions = rowArtField && typeof rowArtField[1] === "object" ? rowArtField[1].select as readonly ArtId[] : undefined;
  const setRow = (index: number, patch: Record<string, unknown> | string, key?: string) => onChange({ items: items.map((item, i) => i === index ? typeof patch === "string" ? patch : { ...item as object, ...patch } : item) }, key);
  const rowField = (item: unknown, index: number, [key, kind]: Field) => {
    const id = `${uid}-${index}-${key}`, row = (typeof item === "string" ? { value: item } : item) as Record<string, unknown>, value = String(row[key] ?? ""), name = `${block.id}-${index}-${key}`;
    // Ready pictures are chosen inside ImagePicker's thumbnail grid, never as a cramped row of ToggleGroup pills.
    if (key === "art") return null;
    // Only what the choice in front needs is asked: a day for a date, an icon and its colour, or a picture. Team members always have their own picture.
    if ((key === "day" && row.front !== "date") || (!serve && (key === "icon" || key === "color") && row.front !== "icon") || (key === "imageUrl" && !pictureRows && !teamRows && row.front !== "picture")) return null;
    if (kind === "picture") return <ImagePicker key={key} tenantId={tenantId} id={id} row label={t("picture")} urlKey="imageUrl" url={value} fileId={row.fileId as string | undefined} alt={String(row.alt ?? "")}
      decorative={row.decorative === true} onChange={(patch, k) => setRow(index, patch, k ? `${block.id}-${index}-${k}` : undefined)}
      art={row.art as ArtId | undefined} artOptions={rowArtOptions} onArt={rowArtOptions ? (art) => setRow(index, { art, fileId: undefined, imageUrl: "" }, name) : undefined}
      suggestions={suggestions} needsAlt={blockPictures({ ...block, items: [item] } as EmailBlock).some((one) => pictureNeedsAlt(one, block.type === "photos"))} />;
    if (typeof kind === "object" && (key === "front" || key === "icon" || key === "color")) {
      const usual = serve ? serveMark(items as { title: string }[], index) : { icon: "check" as const, color: "teal" as const };
      return drawn(id, key, kind.select, String(row[key] ?? (key === "front" ? "" : usual[key])), (row.color as RowColor | undefined) ?? usual.color, (v) => setRow(index, { [key]: v }));
    }
    if (typeof kind === "object") return choice(id, key, kind.select, row[key], (v) => setRow(index, { [key]: v }));
    if (kind === "switch") return null;
    if (kind === "url") return <GoesTo key={key} tenantId={tenantId} origin={origin} id={id} label={t("tapOpens")} place={named(String(row.detail ?? ""))} value={value} onChange={(v) => setRow(index, { [key]: v }, name)} />;
    return <div key={key} className="space-y-2">{block.type === "readings" && key === "passage" && fromBible(index)}<Label htmlFor={id}>{t(key === "value" ? "text" : block.type === "beforeAfter" && key === "label" ? "pictureLabel" : optionNames[key] ?? key)}</Label>
      <Input id={id} className="min-h-11" maxLength={maxLength(block.type, `items.${index}.${key}`)} value={named(value)} onChange={(ev) => { const next = fit(value, coded(ev.target.value), maxLength(block.type, `items.${index}.${key}`)).value; setRow(index, key === "value" ? next : { [key]: next }, name); }} /></div>;
  };
  if (passage !== null) return <div className={cn(!bare && "border-t p-4")} data-block-editor>
    <PassagePicker text={passage === "verse" ? { max: maxLength(block.type, "text")! } : undefined} referenceMax={maxLength(block.type, passage === "verse" ? "reference" : `items.${passage}.passage`)!} onBack={() => setPassage(null)}
      onUse={(found) => { if (passage === "verse") onChange({ text: found.text, reference: found.reference }); else setRow(passage, { passage: found.reference }); setPassage(null); }} />
  </div>;
  return <div className={cn("space-y-4", !bare && "border-t p-4")} data-block-editor>
    {block.type === "verse" && fromBible("verse")}
    {layout}
    {rows && pictureRows && <div className="space-y-3">{items.map((item, index) => <fieldset key={index} className="space-y-3 rounded-xl border p-3" data-part-row="">
      <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{t("row", { number: index + 1 })}</span>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeRow", { number: index + 1 })} onClick={() => onChange({ items: items.filter((_, i) => i !== index) })}><X aria-hidden="true" /></Button></div>
      {rows.fields.map((f) => rowField(item, index, f))}</fieldset>)}
      {items.length < rows.max && <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange({ items: [...items, rows.empty] })}><Plus aria-hidden="true" />{t("addRow")}</Button>}</div>}
    {rows && !pictureRows && <RowList tenantId={tenantId} items={items as ListRow[]} max={rows.max} empty={rows.empty as ListRow} events={block.type === "events" || block.type === "facts"}
      onItems={(next) => onChange({ items: next })} front={(item) => <RowFront item={serve && typeof item !== "string" ? { front: "icon", ...serveMark(items as { title: string }[], (items as ListRow[]).indexOf(item)), ...(item.icon ? { icon: item.icon } : {}) } : item} tenantId={tenantId} circular={teamRows} />}
      words={(item) => typeof item === "string" ? { title: read(item), detail: "" } : { title: read(item.title ?? item.name ?? item.number ?? item.passage ?? ""), detail: read(item.detail ?? item.role ?? item.meaning ?? item.day ?? "") }} onOpenRow={onRowOpen}
      editor={(item, index) => <div className="space-y-3">{rows.fields.map((f) => rowField(item, index, f))}</div>} />}
    {block.type === "text" && <RichTextEditor label={t("richText")} value={block.doc} onChange={(doc) => onChange({ doc }, `${block.id}-doc`)} />}
    {block.type === "social" && <div className="space-y-3">{block.links.map((link, index) => {
      const invalid = link.url !== "" && !httpsUrl(link.url);
      return <div key={index} className="flex flex-wrap items-start gap-2">
        <Input className="min-h-11 w-32" aria-label={t("linkLabel", { number: index + 1 })} value={link.label} maxLength={40} onChange={(ev) => onChange({ links: block.links.map((l, i) => i === index ? { ...l, label: ev.target.value } : l) }, `${block.id}-l${index}`)} />
        <div className="min-w-40 flex-1"><Input className="min-h-11" inputMode="url" aria-label={t("linkAddress", { number: index + 1 })} aria-invalid={invalid || undefined} value={link.url} onChange={(ev) => onChange({ links: block.links.map((l, i) => i === index ? { ...l, url: ev.target.value } : l) }, `${block.id}-u${index}`)} />
          {invalid && <p className="mt-1 text-sm text-destructive">{t("invalidLink")}</p>}</div>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeLink", { number: index + 1 })} onClick={() => onChange({ links: block.links.filter((_, i) => i !== index) })}><X aria-hidden="true" /></Button></div>;
    })}{block.links.length < 6 && <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange({ links: [...block.links, { label: "", url: "" }] })}><Plus aria-hidden="true" />{t("addLink")}</Button>}</div>}
    {shownFields}
    {fields.length === 0 && !rows && block.type !== "text" && block.type !== "social" && <p className="text-sm text-muted-foreground">{t("none")}</p>}
  </div>;
}
