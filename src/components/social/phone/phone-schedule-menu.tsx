/** Derived from Shadcn UI Kit item dashboard-dropdown7 (premium), registry retrieved 2026-12-03, approved 2026-11-16, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { CheckIcon, ChevronDownIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { Schedule } from "@/lib/social/api";

/**
 * "Default schedule ▾" (Eden 16): the posting schedules with a check on the current one, then New schedule and Manage schedules. An empty id is
 * every schedule (the desktop's "All schedules").
 */
export function PhoneScheduleMenu({ schedules, value, onChange, onNew, onManage }: {
  schedules: readonly Schedule[]; value: string; onChange: (id: string) => void; onNew: () => void; onManage: () => void;
}) {
  const t = useTranslations("SocialPhone.queue"), nav = useTranslations("SocialPublish.nav");
  const [open, setOpen] = useState(false);
  const active = schedules.find((item) => item.id === value);
  const options = [{ id: "", name: nav("allSchedules") }, ...schedules.map((item) => ({ id: item.id, name: item.name }))];

  function select(id: string) {
    onChange(id);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("scheduleMenu", { name: active?.name ?? nav("allSchedules") })}
          className="group inline-flex h-11 max-w-[60%] min-w-0 items-center rounded-full text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          data-testid="phone-schedule-menu"
        >
          <span className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full border bg-background px-3 shadow-xs transition-colors group-hover:bg-muted dark:bg-input/30">
            <span className="truncate text-xs font-semibold">
              {active?.name ?? nav("allSchedules")}
            </span>
            <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className="w-72 max-w-[calc(100vw-2rem)] gap-0 p-0"
      >
        <Command className="rounded-xl bg-transparent">
          <CommandList className="max-h-88">
            <CommandGroup className="pb-1">
              {options.map((option) => {
                const isActive = option.id === value;
                return (
                  <CommandItem
                    key={option.id || "all"}
                    value={`${option.name} ${option.id}`}
                    data-checked={isActive}
                    aria-current={isActive ? "true" : undefined}
                    onSelect={() => select(option.id)}
                    className="min-h-11 gap-3 px-2 [&>svg:last-child]:ml-0"
                  >
                    <span className="min-w-0 flex-1 truncate">{option.name}</span>
                    <CheckIcon className={cn("size-4", !isActive && "invisible")} aria-hidden="true" />
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandGroup forceMount className="border-t p-1.5">
            <CommandItem
              forceMount
              value="new-schedule"
              onSelect={() => { setOpen(false); onNew(); }}
              className="min-h-11 gap-3 px-2"
            >
              <PlusIcon aria-hidden="true" />
              {t("newSchedule")}
            </CommandItem>
            <CommandItem
              forceMount
              value="manage-schedules"
              onSelect={() => { setOpen(false); onManage(); }}
              className="min-h-11 gap-3 px-2"
            >
              <Settings2Icon aria-hidden="true" />
              {nav("manageSchedules")}
            </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
