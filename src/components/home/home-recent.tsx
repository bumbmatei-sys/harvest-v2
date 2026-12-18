/** Derived from Shadcn UI Kit item list-block16 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3b). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import {
  ChevronRight,
  FileText,
  Flag,
  MessagesSquare,
  Newspaper,
  Package,
  TextCursorInput,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import type { RecentKind } from "@/server/recent-items";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";

export type RecentRow = {
  key: string;
  kind: RecentKind;
  title: string;
  meta: string;
  href: string;
};
const icons: Record<RecentRow["kind"], LucideIcon> = {
  doc: FileText,
  contact: UserRound,
  campaign: Flag,
  community: MessagesSquare,
  article: Newspaper,
  form: TextCursorInput,
  product: Package,
};

/**
 * "Recently opened" on the phone Home: the kit's member list rows (avatar, title over a muted line, the action at the end), each row a link,
 * divided inside the prototype's card (`quickList`: icon, title, muted line, chevron). The avatar holds the item's kind icon.
 */
export function HomeRecent({ rows }: { rows: readonly RecentRow[] }) {
  return (
    <Card data-home-recent className="gap-0 rounded-2xl py-0 [[data-unified-phone]_&]:max-lg:rounded-[17px]">
      <CardContent className="px-0">
        <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
          {rows.map((row) => {
            const Icon = icons[row.kind];
            return (
              // ItemGroup is a list: each row is its list item, the link inside it.
              <div
                key={row.key}
                role="listitem"
                className="border-b last:border-b-0"
              >
                <Item
                  size="sm"
                  asChild
                  className="min-h-[54px] rounded-none border-0 px-3.5 focus-visible:rounded-none"
                >
                  <Link href={row.href}>
                    <ItemMedia>
                      <Avatar aria-hidden="true">
                        <AvatarFallback className="text-muted-foreground bg-transparent">
                          <Icon className="size-[18px]" />
                        </AvatarFallback>
                      </Avatar>
                    </ItemMedia>
                    <ItemContent className="min-w-0">
                      <ItemTitle className="truncate">{row.title}</ItemTitle>
                      <ItemDescription className="truncate text-xs">
                        {row.meta}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-3.5"
                      />
                    </ItemActions>
                  </Link>
                </Item>
              </div>
            );
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}
