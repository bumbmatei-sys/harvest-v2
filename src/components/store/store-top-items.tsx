/** Derived from Shadcn UI Kit item list-block5 (premium), registry retrieved 2026-12-11, approved 2026-12-03, again 2026-12-10 (Harvest Mobile M8). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  FileText,
  MessagesSquare,
} from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";

const icons = { course: BookOpen, product: FileText, community: MessagesSquare } as const;
export type StoreTopItem = { id: string; title: string; kind: keyof typeof icons; kindLabel: string; /** Null when the server withholds a small count; `note` then says so under the name. */ value: string | null; note?: string; href: string };

/** "Top products" on Store analytics: each course, download or community with its joins and enrolments in the period, most first; a row opens its editor. */
export function StoreTopItems({ title, description, items }: { title: string; description: string; items: readonly StoreTopItem[] }) {
  return (
    <Card className="w-full gap-2" data-testid="store-top-items">
      <CardHeader>
        <CardTitle><h2>{title}</h2></CardTitle>
        <CardDescription className="text-xs">
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
          {items.map((item) => {
            const Icon = icons[item.kind];
            return (
              <div key={item.id} role="listitem" className="border-b last:border-b-0">
              <Item
                asChild
                size="sm"
                className="min-h-11 rounded-none px-0"
              >
                <Link href={item.href} prefetch={false}>
                <ItemMedia className="bg-muted text-muted-foreground size-8 rounded-md border">
                  <Icon className="size-4" aria-hidden="true" />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="w-full font-normal break-words line-clamp-none">{item.title}</ItemTitle>
                  <ItemDescription className="text-xs">{item.kindLabel}</ItemDescription>
                  {item.value === null && <ItemDescription className="text-xs">{item.note}</ItemDescription>}
                </ItemContent>
                <ItemActions className="items-baseline gap-2">
                  {item.value !== null && <span className="text-xl font-semibold tracking-tight tabular-nums">
                    {item.value}
                  </span>}
                  <ChevronRight className="text-muted-foreground size-4 self-center" aria-hidden="true" />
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
