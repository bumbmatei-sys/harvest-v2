"use client";
import { discoverTypeOrder } from "@/lib/discover-taxonomy";
import Link from "next/link";
import { useId, useState } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { LandingContent } from "@/components/connect/landing-view";
import { ResponseForm } from "@/components/connect/response-form";
import { useRequest } from "@/hooks/use-request";
import { campaignLanding, starterResources } from "@/lib/connect-public";
import { sameLandingDefinition, landingDefinition, type LandingCard, type LandingDefinition } from "@/lib/connect-landing";
import type { IntakeManifest } from "@/lib/connect-intake";
import type { EditableLanding } from "@/server/connect-landing";
import { SearchableSelect } from "@/components/searchable-select";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { communitySlugPattern, suggestSlug } from "@/lib/community-editor";

export function LandingEditor({ initial, endpoint, backHref, manifest, communityPicker = false }: { initial: EditableLanding; endpoint: string; backHref: string; manifest: IntakeManifest | null;
  /** C20: offer the "Recommended community" choice (communities are switched on). */
  communityPicker?: boolean }) {
  const t = useTranslations("LandingEditor"), links = useTranslations("ConnectLinks"), resources = useTranslations("Connect"), id = useId(), request = useRequest();
  const [data, setData] = useState(initial), [heading, setHeading] = useState(initial.definition.heading), [welcome, setWelcome] = useState(initial.definition.message);
  const [cards, setCards] = useState(() => initial.definition.cards.map((card, index) => ({ id: `${id}-${index}`, card })));
  const [busy, setBusy] = useState<"save" | "publish" | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false), [communityId, setCommunityId] = useState(initial.definition.communityId ?? "");
  const definition: LandingDefinition = { heading, message: welcome, cards: cards.map(({ card }) => card), ...(communityId ? { communityId } : {}) };
  const recommended = data.communities.find((c) => c.id === communityId);
  const dirty = !sameLandingDefinition(definition, data.definition);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy !== null);
  // "New community": a draft made here and chosen; guests see it only once it is published and listed.
  const [newCommunity, setNewCommunity] = useState<string | null>(null);
  const tenantBase = endpoint.split("/campaigns/")[0];
  async function createCommunity(name: string) {
    const address = suggestSlug(name), slug = communitySlugPattern.test(address) ? address.slice(0, 42) : "community";
    const make = (at: string) => request<{ id: string }>(`${tenantBase}/communities`, { method: "POST", body: { name, slug: at } });
    let made = await make(slug);
    if (!made.ok && made.status === 409) made = await make(`${slug}-${crypto.randomUUID().slice(0, 5)}`);
    if (!made.ok) return made.error;
    const id = made.data.id;
    setData((current) => ({ ...current, communities: [...current.communities, { id, slug, name, tagline: null, live: false }] }));
    setNotice(""); setCommunityId(id);
  }
  async function persist(publish: boolean) {
    setError(""); setNotice("");
    if (!publish && !landingDefinition.safeParse(definition).success) { setError(t("invalid")); return; }
    setBusy(publish ? "publish" : "save");
    const result = await request<EditableLanding>(publish ? `${endpoint}/publish` : endpoint, { method: publish ? "POST" : "PUT", body: {
      expectedRevision: data.revision, expectedCode: data.expectedCode, ...(!publish ? { definition } : {}),
    } });
    setBusy(null);
    if (!result.ok) { setConflict(result.status === 409); setError(result.status === 409 ? t("conflict") : result.status === 400 ? t("invalid") : result.error); return; }
    setData(result.data);
    setNotice(publish && recommended && !recommended.live ? t("publishedWithoutCommunity", { name: recommended.name }) : t(publish ? "published" : "saved"));
  }
  function update(index: number, card: LandingCard) { setNotice(""); setCards(previous => previous.map((item, i) => i === index ? { ...item, card } : item)); }
  function add(card: LandingCard) { setCards(previous => [...previous, { id: crypto.randomUUID(), card }]); setNotice(t("added", { number: cards.length + 1 })); }
  function move(index: number, direction: number) {
    const next = [...cards], cardId = next[index].id, target = index + direction;
    [next[index], next[target]] = [next[target], next[index]]; setCards(next); setNotice(t("moved", { number: target + 1 }));
    const control = direction < 0 ? (target === 0 ? "down" : "up") : (target === next.length - 1 ? "up" : "down");
    requestAnimationFrame(() => document.getElementById(`${cardId}-${control}`)?.focus());
  }
  return <div className="min-w-0 space-y-6">
    <Button variant="link" asChild className="min-h-11 px-0 text-muted-foreground"><Link href={backHref}><ArrowLeft aria-hidden="true" />{links("title")}</Link></Button>
    <div className="space-y-2"><h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1><p className="max-w-3xl text-muted-foreground">{t("description")}</p>
      <p className="text-sm text-muted-foreground">{t(dirty ? "unsavedDraft" : !data.published ? "privateDraft" : data.published.revision === data.revision ? "publishedCurrent" : "unpublishedChanges")}</p>
      {dirty && <Badge variant="secondary">{t("unsaved")}</Badge>}
    </div>
    {!data.permissions.edit && <Alert><AlertDescription>{t("readOnly")}</AlertDescription></Alert>}
    {!data.permissions.publish && data.permissions.edit && <p data-phone-keep className="text-sm text-muted-foreground">{t("ownerOnly")}</p>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}{conflict && <Button variant="outline" className="mt-3 min-h-11 self-start" onClick={() => { if (dirty) setDestination(location.href); else location.reload(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}
    <p role="status" aria-live="polite" className="text-sm">{notice}</p>
    <div className="grid min-w-0 gap-8 xl:grid-cols-2">
      <form className="min-w-0" onSubmit={event => { event.preventDefault(); if (!busy && !conflict) void persist(false); }}>
        <fieldset disabled={Boolean(busy) || !data.permissions.edit || conflict} className="min-w-0 space-y-6">
          <FieldGroup>
            <Field><FieldLabel htmlFor={`${id}-heading`}>{t("heading")}</FieldLabel><Input id={`${id}-heading`} placeholder={t("headingPlaceholder")} value={heading} onChange={e => setHeading(e.target.value)} maxLength={120} className="min-h-11" aria-describedby={`${id}-heading-help`} /><FieldDescription id={`${id}-heading-help`}>{t("headingHelp")}</FieldDescription></Field>
            <Field><FieldLabel htmlFor={`${id}-message`}>{t("message")}</FieldLabel><Textarea id={`${id}-message`} placeholder={t("messagePlaceholder")} value={welcome} onChange={e => setWelcome(e.target.value)} maxLength={600} rows={5} aria-describedby={`${id}-message-help`} /><FieldDescription id={`${id}-message-help`}>{t("messageHelp")}</FieldDescription></Field>
          </FieldGroup>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t("cards")}</h2><p className="text-sm text-muted-foreground">{t("cardCount", { count: cards.length })}</p></div>
          <p className="text-sm text-muted-foreground">{t("cardsHelp")}</p>
          <ol className="space-y-4">{cards.map(({ id: cardId, card }, index) => <li key={cardId}><Card className="min-w-0">
            <CardHeader><CardTitle><h3>{t("cardLegend", { number: index + 1 })}</h3></CardTitle></CardHeader>
            <CardContent className="min-w-0 space-y-4">
              {card.kind === "resource" ? <Field><FieldLabel htmlFor={`${cardId}-resource`}>{t("resourceLabel")}</FieldLabel><NativeSelect id={`${cardId}-resource`} value={card.resourceId} onChange={e => update(index, { kind: "resource", resourceId: e.target.value as typeof card.resourceId })} className="min-h-11 max-w-full">
                {starterResources.map(({ id }) => <NativeSelectOption key={id} value={id}>{resources(`resources.${id}.title`)}</NativeSelectOption>)}
              </NativeSelect></Field> : <FieldGroup>
                <Field><FieldLabel htmlFor={`${cardId}-category`}>{t("category")}</FieldLabel><NativeSelect id={`${cardId}-category`} value={card.category} onChange={e => update(index, { ...card, category: e.target.value as typeof card.category, price: e.target.value === "community" ? "free" : card.price })} className="min-h-11">
                  {discoverTypeOrder.map(type => <NativeSelectOption key={type} value={type}>{t(type)}</NativeSelectOption>)}
                </NativeSelect></Field>
                <Field><FieldLabel htmlFor={`${cardId}-title`}>{t("cardTitle")}</FieldLabel><Input id={`${cardId}-title`} placeholder={t("cardTitlePlaceholder")} value={card.title} onChange={e => update(index, { ...card, title: e.target.value })} required maxLength={120} className="min-h-11" /></Field>
                <Field><FieldLabel htmlFor={`${cardId}-description`}>{t("cardDescription")}</FieldLabel><Textarea id={`${cardId}-description`} placeholder={t("cardDescriptionPlaceholder")} value={card.description} onChange={e => update(index, { ...card, description: e.target.value })} maxLength={300} /></Field>
                <Field><FieldLabel htmlFor={`${cardId}-url`}>{t("url")}</FieldLabel><Input id={`${cardId}-url`} type="url" placeholder={t("urlPlaceholder")} value={card.url} onChange={e => update(index, { ...card, url: e.target.value })} required maxLength={2048} className="min-h-11" aria-describedby={`${cardId}-url-help`} /><FieldDescription id={`${cardId}-url-help`}>{t("urlHelp")}</FieldDescription></Field>
                <Field><FieldLabel htmlFor={`${cardId}-price`}>{t("price")}</FieldLabel><NativeSelect id={`${cardId}-price`} aria-describedby={`${cardId}-price-help`} value={card.price} disabled={card.category === "community"} onChange={e => update(index, { ...card, price: e.target.value as typeof card.price })} className="min-h-11"><NativeSelectOption value="free">{t("free")}</NativeSelectOption><NativeSelectOption value="paid">{t("paid")}</NativeSelectOption></NativeSelect><FieldDescription id={`${cardId}-price-help`}>{t(card.category === "community" ? "communityFree" : "priceHelp")}</FieldDescription></Field>
              </FieldGroup>}
              <div className="flex flex-wrap gap-2">
                <Button id={`${cardId}-up`} type="button" variant="outline" className="min-h-11 min-w-11" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("up", { number: index + 1 })}><ArrowUp aria-hidden="true" />{t("moveUp")}</Button>
                <Button id={`${cardId}-down`} type="button" variant="outline" className="min-h-11 min-w-11" disabled={index === cards.length - 1} onClick={() => move(index, 1)} aria-label={t("down", { number: index + 1 })}><ArrowDown aria-hidden="true" />{t("moveDown")}</Button>
                <Button id={`${cardId}-remove`} type="button" variant="outline" className="min-h-11 min-w-11" onClick={() => { const target = cards[index + 1]?.id ?? cards[index - 1]?.id; setCards(previous => previous.filter(item => item.id !== cardId)); setNotice(t("removed")); requestAnimationFrame(() => document.getElementById(target ? `${target}-remove` : `${id}-add-resource`)?.focus()); }} aria-label={t("remove", { number: index + 1 })}><Trash2 aria-hidden="true" />{t("removeAction")}</Button>
              </div>
            </CardContent>
          </Card></li>)}</ol>
          <div className="flex flex-wrap gap-2"><Button id={`${id}-add-resource`} type="button" variant="outline" disabled={cards.length >= 8} className="min-h-11 whitespace-normal" onClick={() => add({ kind: "resource", resourceId: "first-reading" })}><Plus aria-hidden="true" />{t("addResource")}</Button>
            <Button type="button" variant="outline" disabled={cards.length >= 8} className="min-h-11 whitespace-normal" onClick={() => add({ kind: "external", category: "community", price: "free", title: "", description: "", url: "" })}><Plus aria-hidden="true" />{t("addExternal")}</Button></div>
          {communityPicker && <Field><FieldLabel htmlFor={`${id}-community`}>{t("recommendedCommunity")}</FieldLabel>
            <SearchableSelect id={`${id}-community`} ariaLabel={t("recommendedCommunity")} className="w-full lg:min-h-11" value={communityId || undefined}
              onChange={(value) => { setNotice(""); setCommunityId(value ?? ""); }} allLabel={t("noCommunity")} placeholder={communityId && !recommended ? t("communityUnavailable") : t("noCommunity")}
              searchLabel={t("searchCommunities")} emptyLabel={t("noCommunityMatch")} options={data.communities.map((c) => ({ value: c.id, label: c.name }))}
              createNew={data.permissions.newCommunity ? { label: t("newCommunity"), onSelect: (name) => setNewCommunity(name) } : undefined} />
            {recommended && !recommended.live && <FieldDescription>{t("communityNotPublic")}</FieldDescription>}
            <NameSheet open={newCommunity !== null} onOpenChange={(open) => !open && setNewCommunity(null)} title={t("newCommunity")} label={t("communityName")}
              initial={newCommunity ?? ""} submitLabel={t("createCommunity")} onSubmit={createCommunity} /></Field>}
          <p className="text-sm text-muted-foreground">{t("publicationHelp")}</p>
          <div className="flex flex-wrap gap-3"><Button type="submit" disabled={!dirty} className="min-h-11">{t(busy === "save" ? "saving" : "save")}</Button>
            {data.permissions.publish && <Button type="button" variant="outline" className="min-h-11" disabled={dirty || data.revision === 0 || data.published?.revision === data.revision} onClick={() => void persist(true)}>{t(busy === "publish" ? "publishing" : "publish")}</Button>}
          </div>{dirty && <p className="text-sm text-muted-foreground">{t("saveFirst")}</p>}
        </fieldset>
      </form>
      <section className="min-w-0 space-y-4" aria-label={t("preview")}>
        <div className="space-y-2"><h2 className="text-lg font-semibold">{t("preview")}</h2><p className="text-sm text-muted-foreground">{t("previewHelp")}</p></div>
        <div className="min-w-0 rounded-xl border bg-background p-4 sm:p-6">
          <LandingContent landing={campaignLanding("en", data.title, definition, communityPicker && recommended?.live ? { slug: recommended.slug, name: recommended.name, tagline: recommended.tagline } : undefined)} responseHref={manifest ? "#response-form" : undefined} invitationAvailable={Boolean(manifest?.purposes.includes("account_communications"))} preview />
          {manifest && <ResponseForm manifest={manifest} endpoint="" preview />}
        </div>
      </section>
    </div>
    <AlertDialog open={destination !== null} onOpenChange={open => { if (!open) { setDestination(null); } }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t("leaveTitle")}</AlertDialogTitle><AlertDialogDescription>{t("leaveBody")}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("stay")}</AlertDialogCancel><AlertDialogAction className="min-h-11" onClick={leave}>{t("leave")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
