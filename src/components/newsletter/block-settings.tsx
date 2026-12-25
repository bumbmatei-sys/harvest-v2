"use client";
import { useId } from "react";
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
import { httpsUrl, partOf, type ArtId, type EmailBlock, type RowColor, type RowIcon } from "@/lib/email/blocks";
import type { Field } from "@/lib/email/parts/define";

const rowGlyphs: Record<RowIcon, LucideIcon> = { check: Check, pin: MapPin, person: User, people: Users, heart: Heart, book: BookOpen, bowl: Soup, box: Package, home: Home, clock: Clock, car: Car, calendar: Calendar };
function RowGlyph({ icon }: { icon: RowIcon }) {
  const Glyph = rowGlyphs[icon];
  return <Glyph aria-hidden="true" className="size-5" />;
}
const merge = ["{{firstName}}", "{{ministryName}}"];
type ListRow = string | { front?: string; day?: string; icon?: RowIcon; color?: RowColor; art?: ArtId; imageUrl?: string; title?: string; detail?: string };
/** What stands in front of a row, as the email draws it. */
function RowFront({ item }: { item: ListRow }) {
  if (typeof item === "string") return null;
  const box = "grid h-[52px] w-12 shrink-0 place-items-center overflow-hidden rounded-[14px] text-center";
  if (item.front === "date") { const { day, weekday } = readDay(item.day ?? "");
    return <span aria-hidden="true" className={box} style={{ background: emailColors.day, color: emailColors.white }}><span className="leading-tight font-bold uppercase">{weekday && <span className="block text-xs">{weekday}</span>}<span className="block text-xl">{day}</span></span></span>; }
  if (item.front === "icon") return <span aria-hidden="true" className={box} style={{ background: rowColours[item.color ?? "teal"], color: emailColors.white }}><RowGlyph icon={item.icon ?? "check"} /></span>;
  if (item.front !== "picture") return null;
  const picture = item.imageUrl || (item.art ? `/email/${item.art}.jpg` : "");
  // eslint-disable-next-line @next/next/no-img-element -- the row's own picture, shown small
  return picture ? <img src={picture} alt="" className="h-[52px] w-12 shrink-0 rounded-[14px] object-cover" /> : null;
}
/** What the options call a field, where the drawing's word differs from the one beside the text in the email. */
const optionNames: Record<string, string> = { heading: "blockTitle", buttonLabel: "buttonText", buttonUrl: "goesTo", linkUrl: "goesTo", url: "goesTo" };

/** The picture card's layouts, each drawn small, and the values the block keeps for them. */
const layouts = [["left", { style: "card", align: "left" }], ["centered", { style: "card", align: "center" }], ["wide", { style: "open" }], ["over", { style: "over" }], ["none", { style: "plain" }]] as const;
function layoutOf(block: { style?: string; align?: string }) {
  if (block.style === "story") return "";
  return block.style === "open" ? "wide" : block.style === "over" ? "over" : block.style === "plain" ? "none" : block.align === "center" ? "centered" : "left";
}
function LayoutPicture({ name, picture }: { name: (typeof layouts)[number][0]; picture: string }) {
  const bar = (more: string) => <span className={cn("block h-1.5 shrink-0 rounded-full bg-foreground/70", more)} />;
  const thin = (more = "") => <span className={cn("block h-1 w-4/5 shrink-0 rounded-full bg-foreground/35", more)} />;
  // eslint-disable-next-line @next/next/no-img-element -- the block's own picture, shown small
  const image = (more: string) => <img src={picture} alt="" className={cn("block w-full shrink-0 rounded-[5px] object-cover", more)} />;
  return <span aria-hidden="true" className="relative flex h-[84px] w-full flex-col gap-1.5 overflow-hidden rounded-xl bg-muted p-2">
    {name === "none" ? <>{bar("mt-6 w-full")}{bar("w-2/3")}{thin()}</>
      : name === "over" ? <>{image("h-full")}<span className="absolute inset-x-3.5 bottom-3.5 space-y-1.5"><span className="block h-1.5 rounded-full bg-background" /><span className="block h-1 w-2/3 rounded-full bg-background" /></span></>
        : <>{image(name === "wide" ? "-mx-2 -mt-2 h-10 w-[calc(100%+1rem)] rounded-none" : "h-9")}{bar(name === "wide" ? "w-full" : name === "centered" ? "w-2/3 self-center" : "w-2/3")}{thin(name === "centered" ? "self-center" : "")}</>}
  </span>;
}

/** Settings for the selected block: a small descriptor table drives every block type, so there is one form, not thirteen. */
export function BlockSettings({ block, onChange, tenantId, suggestions }: { block: EmailBlock; onChange: (patch: Record<string, unknown>, key?: string) => void; tenantId: string; suggestions: boolean }) {
  const t = useTranslations("NewsletterCampaigns.fields"), e = useTranslations("NewsletterCampaigns.editor"), uid = useId();
  const record = block as unknown as Record<string, unknown>;
  const part = partOf(block.type), fields = part.fields;
  const insert = (key: string, token: string) => onChange({ [key]: String(record[key] ?? "") + token }, `${block.id}-${key}`);
  /** A choice from a short list, as buttons; nothing is pressed while none is chosen. */
  const choice = (id: string, key: string, options: readonly string[], value: unknown, set: (value: string) => void) => <div key={key} className="space-y-2"><span id={id} className="text-sm font-medium">{t(key)}</span>
    <ToggleGroup type="single" aria-labelledby={id} value={String(value ?? "")} onValueChange={(v) => { if (v) set(v); }} spacing={1} className="flex w-full flex-wrap justify-start">
      {options.map((o) => <ToggleGroupItem key={o} value={o} className="min-h-11 min-w-11 flex-1 rounded-full border data-[state=on]:border-primary">{t(`options.${o}`)}</ToggleGroupItem>)}
    </ToggleGroup></div>;
  const hero = block.type === "hero", hasSwitch = hero || block.type === "giving", buttonOff = record.noButton === true, hasArt = fields.some(([name]) => name === "art");
  const field = ([key, kind]: Field) => {
    const id = `${uid}-${key}`, value = record[key];
    // The layout pictures stand for style and alignment, and the ready pictures are chosen with the picture.
    if ((hero && (key === "style" || key === "align")) || key === "art") return null;
    if (hero && (key === "play" || key === "length") && record.play === undefined) return null;
    if (hasSwitch && buttonOff && (key === "buttonLabel" || key === "buttonUrl")) return null;
    if (kind === "picture") return <ImagePicker key={key} row tenantId={tenantId} id={id} label={t(block.type === "video" ? "thumbnail" : "picture")} urlKey={key} url={String(value ?? "")}
      fileId={record.fileId as string | undefined} alt={String(record.alt ?? "")} decorative={record.decorative === true} onChange={(patch, k) => onChange(patch, k ? `${block.id}-${k}` : undefined)}
      art={record.art as ArtId | undefined} onArt={hasArt ? (art) => onChange({ art, fileId: undefined, [key]: "" }) : undefined}
      videoUrl={block.type === "video" ? block.videoUrl : undefined} suggestions={suggestions} requireAlt={block.type === "image"} />;
    if (kind === "switch") return <Label key={key} htmlFor={id} className="flex min-h-11 items-center justify-between gap-3">{t(key)}<Switch id={id} checked={value === true} onCheckedChange={(v) => onChange({ [key]: v })} /></Label>;
    if (typeof kind === "object") return choice(id, key, kind.select, value, (v) => onChange({ [key]: v }));
    const invalid = kind === "url" && typeof value === "string" && value !== "" && !httpsUrl(value);
    return <div key={key} className="space-y-2">
      <div className="flex items-center justify-between gap-2"><Label htmlFor={id}>{t(optionNames[key] ?? key)}</Label>
        {kind === "area" && <span className="flex gap-1">{merge.map((token) => <Button key={token} type="button" variant="ghost" size="sm" className="min-h-11 text-xs" aria-label={e("insertField", { field: e(token === merge[0] ? "firstName" : "ministryName") })} onClick={() => insert(key, token)}>{e(token === merge[0] ? "firstName" : "ministryName")}</Button>)}</span>}</div>
      {kind === "area" ? <Textarea id={id} rows={3} maxLength={800} value={String(value ?? "")} onChange={(ev) => onChange({ [key]: ev.target.value }, `${block.id}-${key}`)} />
        : <Input id={id} className="min-h-11" placeholder={key === "kicker" ? t("optional") : undefined} inputMode={kind === "url" ? "url" : undefined} maxLength={kind === "url" ? 2000 : 200} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} value={String(value ?? "")} onChange={(ev) => onChange({ [key]: ev.target.value }, `${block.id}-${key}`)} />}
      {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{t("invalidLink")}</p>}
    </div>;
  };
  // Off leaves the button's words and address as typed; the email just has no button.
  const buttonSwitch = <Label key="button-switch" htmlFor={`${uid}-button`} className="flex min-h-11 items-center justify-between gap-3">{t("button")}
    <Switch id={`${uid}-button`} checked={!buttonOff} onCheckedChange={(on) => onChange({ noButton: on ? undefined : true })} /></Label>;
  const layout = block.type === "hero" && <div className="space-y-2"><span id={`${uid}-layout`} className="text-sm font-medium">{t("style")}</span>
    <ToggleGroup type="single" aria-labelledby={`${uid}-layout`} value={layoutOf(block)} spacing={1} className="grid w-full grid-cols-5 items-start"
      onValueChange={(v) => { const found = layouts.find(([name]) => name === v); if (found) onChange(found[1]); }}>
      {layouts.map(([name]) => <ToggleGroupItem key={name} value={name} data-layout={name} data-form-plain="" className="before:hidden h-auto! min-h-11 w-full min-w-0 flex-col justify-start gap-1 rounded-2xl border-2 border-transparent p-0.5 text-xs font-normal data-[state=on]:border-[var(--hv-blue)] data-[state=on]:bg-transparent">
        <LayoutPicture name={name} picture={block.fileId ? `/api/files/public/${tenantId}/${block.fileId}` : block.imageUrl || `/email/${block.art ?? "wheat"}.jpg`} />
        <span className="w-full text-center leading-tight whitespace-normal">{t(`layouts.${name}`)}</span></ToggleGroupItem>)}
    </ToggleGroup></div>;
  const shownFields = fields.flatMap((one) => one[0] === "buttonLabel" && hasSwitch ? [buttonSwitch, field(one)] : [field(one)]);
  const rows = part.rows, items = (record.items ?? []) as unknown[];
  const setRow = (index: number, patch: Record<string, unknown> | string, key?: string) => onChange({ items: items.map((item, i) => i === index ? typeof patch === "string" ? patch : { ...item as object, ...patch } : item) }, key);
  const rowField = (item: unknown, index: number, [key, kind]: Field) => {
    const id = `${uid}-${index}-${key}`, row = (typeof item === "string" ? { value: item } : item) as Record<string, unknown>, value = String(row[key] ?? ""), name = `${block.id}-${index}-${key}`;
    if (kind === "picture") return <ImagePicker key={key} tenantId={tenantId} id={id} row label={t("picture")} urlKey="imageUrl" url={value} fileId={row.fileId as string | undefined} alt={String(row.alt ?? "")}
      decorative={row.decorative === true} onChange={(patch, k) => setRow(index, patch, k ? `${block.id}-${index}-${k}` : undefined)} suggestions={suggestions} requireAlt={block.type === "photos"} />;
    // Only what the choice in front needs is asked: a day for a date, an icon and its colour, or a picture.
    if ((key === "day" && row.front !== "date") || ((key === "icon" || key === "color") && row.front !== "icon") || ((key === "art" || key === "imageUrl") && block.type !== "photos" && row.front !== "picture")) return null;
    if (typeof kind === "object" && (key === "front" || key === "icon" || key === "color")) return <div key={key} className="space-y-2"><span id={id} className="text-sm font-medium">{t(key)}</span>
      <ToggleGroup type="single" aria-labelledby={id} value={String(row[key] ?? "")} onValueChange={(v) => { if (v) setRow(index, { [key]: v }); }} spacing={1}
        className="flex w-full flex-wrap justify-start">
        {kind.select.map((option) => <ToggleGroupItem key={option} value={option} aria-label={t(`options.${option}`)}
          className={cn("min-h-11 min-w-11", key === "front" ? "flex-1 rounded-full border data-[state=on]:border-primary" : key === "icon" ? "size-11 rounded-xl border data-[state=on]:border-primary data-[state=on]:ring-2 data-[state=on]:ring-primary/40" : "size-11 rounded-full p-1.5 data-[state=on]:ring-2 data-[state=on]:ring-foreground")}>
          {key === "front" ? t(`options.${option}`) : key === "icon" ? <RowGlyph icon={option as RowIcon} /> : <span aria-hidden="true" className="block size-full rounded-full" style={{ background: rowColours[option as RowColor] }} />}
        </ToggleGroupItem>)}
      </ToggleGroup></div>;
    if (typeof kind === "object") return choice(id, key, kind.select, row[key], (v) => setRow(index, { [key]: v }));
    if (kind === "switch") return null;
    const invalid = kind === "url" && value !== "" && !httpsUrl(value);
    return <div key={key} className="space-y-2"><Label htmlFor={id}>{t(key === "value" ? "text" : optionNames[key] ?? key)}</Label>
      <Input id={id} className="min-h-11" inputMode={kind === "url" ? "url" : undefined} maxLength={kind === "url" ? 2000 : 200} aria-invalid={invalid || undefined} value={value} onChange={(ev) => setRow(index, key === "value" ? ev.target.value : { [key]: ev.target.value }, name)} />
      {invalid && <p className="text-sm text-destructive">{t("invalidLink")}</p>}</div>;
  };
  return <div className="space-y-4 border-t p-4" data-block-editor>
    {layout}
    {rows && block.type === "photos" && <div className="space-y-3">{items.map((item, index) => <fieldset key={index} className="space-y-3 rounded-xl border p-3" data-part-row="">
      <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{t("row", { number: index + 1 })}</span>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeRow", { number: index + 1 })} onClick={() => onChange({ items: items.filter((_, i) => i !== index) })}><X aria-hidden="true" /></Button></div>
      {rows.fields.map((f) => rowField(item, index, f))}</fieldset>)}
      {items.length < rows.max && <Button type="button" variant="outline" className="min-h-11" onClick={() => onChange({ items: [...items, rows.empty] })}><Plus aria-hidden="true" />{t("addRow")}</Button>}</div>}
    {rows && block.type !== "photos" && <RowList tenantId={tenantId} items={items as ListRow[]} max={rows.max} empty={rows.empty as ListRow} events={block.type === "events" || block.type === "facts"}
      onItems={(next) => onChange({ items: next })} front={(item) => <RowFront item={item} />}
      words={(item) => typeof item === "string" ? { title: item, detail: "" } : { title: item.title ?? "", detail: item.detail ?? "" }}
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
