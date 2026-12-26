import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

/** Searches every member on the server, for a community too big to read at once. A plain form: Enter asks, the address keeps the words. */
export function MemberSearch({ action, query, tab }: { action: string; query: string; /** Kept in the address, for a page with tabs. */ tab?: string }) {
  const t = useTranslations("CommunityForum");
  return <form role="search" action={action} data-member-search="">
    {tab && <input type="hidden" name="tab" value={tab} />}
    <InputGroup className="min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" name="q" aria-label={t("searchEveryone")} placeholder={t("searchEveryone")} defaultValue={query} key={query} maxLength={80} enterKeyHint="search" /></InputGroup>
  </form>;
}
