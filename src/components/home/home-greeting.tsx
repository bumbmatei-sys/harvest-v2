/** Derived from Shadcn UI Kit item welcome-card1 (premium), registry retrieved 2026-12-12, approved 2026-12-12 (FA-8 free app Home). Kit code; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { Bell } from "lucide-react";

import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";

/**
 * The personal Home's greeting (prototype `.hv-greeting`): the person's name over a short line, with the round bell at the end. The kit's welcome card
 * keeps its header (title over description) and its outline action, which becomes the bell; it draws no card frame, background or picture, as the
 * prototype greeting sits on the page. The bell shows a dot while anything is unread and opens the notifications.
 */
export function HomeGreeting({ title, description, bell }: { title: string; description: string; bell: { href: string; label: string; unread: number } }) {
  return (
    <Card data-home-greeting="" className="relative w-full gap-0 overflow-visible rounded-none border-0 bg-transparent! py-0 shadow-none!">
      <CardHeader className="items-center gap-1 px-0">
        <CardTitle className="text-xl font-medium tracking-tight break-words"><h2>{title}</h2></CardTitle>
        <CardDescription className="text-sm">{description}</CardDescription>
        <CardAction className="row-span-2 self-center">
          <PhoneRoundButton asChild type={undefined} label={bell.label} data-home-bell="">
            <Link href={bell.href} prefetch={false}>
              <Indicator shape="circle"><Bell aria-hidden="true" className="size-[18px]" /><IndicatorBadge dot size="sm" tone="default" show={bell.unread > 0} position="top-right" data-unread-dot="" /></Indicator>
            </Link>
          </PhoneRoundButton>
        </CardAction>
      </CardHeader>
    </Card>
  );
}
