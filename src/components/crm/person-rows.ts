import type { getFormatter, getTranslations } from "next-intl/server";
import { customFieldKey } from "@/lib/crm-fields";
import { consentTone } from "@/lib/crm-consent-tone";
import type { listContacts } from "@/server/contacts";
import { customCell } from "./list-parts";
import { firstTag, personCaption, personTags } from "@/lib/people-chips";
import type { GridRow } from "./record-grid";

type List = Awaited<ReturnType<typeof listContacts>>;

function tagCell(t: Awaited<ReturnType<typeof getTranslations<"Crm">>>, tags: string[]): GridRow["cells"][string] {
  return { text: tags[0] ?? t("noTags"), muted: tags.length === 0, more: tags.length > 1 ? tags.length - 1 : undefined, title: tags.join(", ") || undefined };
}

/** People list rows for the grid. Shared by CRM People and the newsletter Audience lens, so a person reads the same in both. */
export function personRows({ t, format, tenantId, list, sourceAccess }: {
  t: Awaited<ReturnType<typeof getTranslations<"Crm">>>; format: Awaited<ReturnType<typeof getFormatter>>; tenantId: string; list: List; sourceAccess: boolean;
}): GridRow[] {
  const people = `/workspaces/${tenantId}/crm/people`, companies = `/workspaces/${tenantId}/crm/companies`;
  return list.rows.map((person) => {
    const email = person.identifiers.find((item) => item.kind === "email")?.value, phone = person.identifiers.find((item) => item.kind === "phone")?.value;
    const [primary, ...others] = person.companies;
    const cells: GridRow["cells"] = {
      company: primary ? { text: primary.name, href: `${companies}/${primary.companyId}`, more: others.length, title: [primary, ...others].map((item) => item.name).join(", ") } : { text: t("noCompany"), muted: true },
      email: { text: email ?? t("notProvided"), muted: true, edit: { kind: "email", value: email ?? "", target: "builtin", field: "email", maxLength: 254 } },
      phone: { text: phone ?? t("notProvided"), muted: true, edit: { kind: "tel", value: phone ?? "", target: "builtin", field: "phone", maxLength: 40 } },
      // Tags (People list, 17 Dec 2026): the first tag, with +N for the rest; the full list is the cell's tooltip.
      tags: tagCell(t, personTags(list.definitions, person.custom)),
      kind: { text: person.kinds.length ? person.kinds.map((kind) => t(`kinds.${kind}`)).join(", ") : t("empty"), muted: person.kinds.length === 0 },
      marketing: { text: t(`marketing.${person.marketingEmail}`), badge: person.marketingEmail },
      ...(sourceAccess ? {source: {text: person.sourceKinds?.length ? person.sourceKinds.map(kind => t(`sourceHistory.${kind}`)).join(", ") : t("sourceHistory.unknown"), muted: true}} : {}),
      created: { text: format.dateTime(person.createdAt, "date"), muted: true },
      updated: { text: format.dateTime(person.updatedAt, "date"), muted: true },
    };
    for (const field of list.definitions) cells[customFieldKey(field.key)] = customCell(t, format, tenantId, field, person.custom[field.key], list.related);
    return { id: person.id, version: person.version, name: person.name, href: `${people}/${person.id}`, secondary: email ?? primary?.name ?? t("notProvided"), cells,
      // Phone row caption (founder, 4 Dec 2026): the person's first tag and primary organization ("Partner · Hope Church"); consent stays on the
      // person page. With neither, the row falls back to `secondary`.
      caption: personCaption(firstTag(list.definitions, person.custom), primary?.name) ?? undefined, starred: person.starred,
      // Phone rows show name, email and the consent badge only (founder, 3 Dec 2026); the whole row opens the person.
      summary: { status: { text: t(`marketing.${person.marketingEmail}`), tone: consentTone(person.marketingEmail) } } };
  });
}
