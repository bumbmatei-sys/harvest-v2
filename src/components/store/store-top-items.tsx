/** Derived from Shadcn UI Kit item list-block5 (premium), registry retrieved 2026-12-11, approved 2026-12-03, again 2026-12-10 (Harvest Mobile M8). Kit code; local changes: docs/ui-sources.md. */
import {
  BookOpen,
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
export type StoreTopItem = { id: string; title: string; kind: keyof typeof icons; kindLabel: string; value: string };

/** "Top products" on Store analytics: each course, download or community with its joins and enrolments in the period, most first. */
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
              <Item
                key={item.id}
                role="listitem"
                size="sm"
                variant="outline"
                className="min-h-11 rounded-none border-x-0 border-t-0 px-0 last:border-b-0"
              >
                <ItemMedia className="bg-muted text-muted-foreground size-8 rounded-md border">
                  <Icon className="size-4" aria-hidden="true" />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="w-full truncate font-normal">{item.title}</ItemTitle>
                  <ItemDescription className="text-xs">{item.kindLabel}</ItemDescription>
                </ItemContent>
                <ItemActions className="items-baseline gap-2">
                  <span className="text-xl font-semibold tracking-tight tabular-nums">
                    {item.value}
                  </span>
                </ItemActions>
              </Item>
            );
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}
