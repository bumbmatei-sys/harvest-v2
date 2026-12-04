/** Derived from Shadcn UI Kit item ai-chat18 (premium), registry retrieved 2026-12-04, approved 2026-12-04 (S5/S6 side pane): contents/blocks/application-ui/ai-chat/18/index.tsx. Local changes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";
import { ArrowUpIcon, BotIcon, ChevronDownIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ui/prompt-input";

/**
 * The assistant view of the shared side pane (Phase 0 S6), from the kit's assistant side panel: the header with the thread menu, the conversation
 * area and the composer. The assistant does not work yet, so this is its honest empty state: no threads, no answers, no sources or follow-up
 * suggestions, and a composer that cannot send. Nothing here calls a model or any server. The whole view is behind the server-side assistant
 * switch (src/server/assistant-panel.ts), off by default.
 */
export function AssistantPanel({ back, close, headingId }: { back?: React.ReactNode; close?: React.ReactNode; headingId: string }) {
  const t = useTranslations("SidePane");

  return (
    <div data-assistant-panel className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-1 border-b px-3 max-lg:h-auto max-lg:min-h-14 max-lg:py-1.5">
        <h2 id={headingId} tabIndex={-1} data-side-pane-heading className="sr-only">{t("assistant")}</h2>
        {back}
        <BotIcon aria-hidden="true" className="text-muted-foreground mx-1 size-4" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="min-h-11 min-w-0 font-medium lg:min-h-8">
              <span className="truncate">{t("newThread")}</span>
              <ChevronDownIcon aria-hidden="true" className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>{t("recentThreads")}</DropdownMenuLabel>
            <DropdownMenuItem disabled className="min-h-11 lg:min-h-8">{t("noThreads")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {close && <div className="ml-auto flex items-center">{close}</div>}
      </header>

      <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-5 py-5">
        <Empty className="border-0 p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon"><BotIcon aria-hidden="true" /></EmptyMedia>
            <EmptyTitle data-assistant-unavailable>{t("assistantUnavailable")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      </div>

      <div className="shrink-0 space-y-2 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <PromptInput
          onSubmit={() => undefined}
          aria-label={t("assistantComposer")}
          className="*:data-[slot=input-group]:bg-card *:data-[slot=input-group]:border-border *:data-[slot=input-group]:shadow-xs"
        >
          <PromptInputBody>
            <PromptInputTextarea
              disabled
              aria-label={t("askAssistant")}
              placeholder={t("askAssistant")}
              className="min-h-12 px-4 pt-3"
            />
          </PromptInputBody>
          <PromptInputFooter className="p-2.5">
            <PromptInputTools />
            <PromptInputSubmit disabled label={t("send")} className="size-11 rounded-full lg:size-8">
              <ArrowUpIcon />
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
