/** Harvest-owned composition, no kit code: the chat-app row (ChatListRow, src/components/chat/chat-list-row.tsx) and UserAvatar in the list-block16 people-row layout (approved 3 Dec 2026), Eden 23. Notes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { Button } from "@/components/ui/button";

export type DmPeoplePerson = { id: string; name: string; role?: string };

/**
 * "People you can message" under the conversation list on phones (Harvest Mobile M13, Eden 23): up to five people from the existing people search,
 * each row opening the member's profile and a Say hi button that starts a message to them, then See everyone (the new message screen).
 */
export function DmPeople({ people, onProfile, onSayHi, onEveryone }: {
  people: DmPeoplePerson[];
  onProfile: (person: DmPeoplePerson) => void;
  onSayHi: (person: DmPeoplePerson) => void;
  onEveryone: () => void;
}) {
  const t = useTranslations("CommunityDm"), roles = useTranslations("CommunityEditor.roles");
  if (!people.length) return null;
  return <section aria-labelledby="dm-people-title" className="pb-4 lg:hidden" data-dm-people="">
    <h3 id="dm-people-title" className="px-6 pt-4 pb-1 text-sm text-muted-foreground">{t("peopleYouCanMessage")}</h3>
    <ul className="block min-w-0">
      {people.map(person => <ChatListRow key={person.id} active={null} onSelect={() => onProfile(person)} buttonClassName="min-h-14 gap-3 py-2"
        avatar={<UserAvatar name={person.name} className="size-11" />} name={person.name}
        preview={person.role ? <span className="truncate text-sm text-muted-foreground">{roles(person.role as "owner")}</span> : undefined}
        buttonProps={{ "data-dm-person": person.id }}
        menu={<Button variant="outline" className="me-4 min-h-11 shrink-0 rounded-full" aria-label={t("sayHiTo", { name: person.name })} onClick={() => onSayHi(person)}>{t("sayHi")}</Button>} />)}
    </ul>
    <Button variant="ghost" className="ms-3 min-h-11 text-muted-foreground" onClick={onEveryone}>{t("seeEveryone")}</Button>
  </section>;
}
