"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import type { SettingsSectionId } from "@/lib/settings-sections";
import { useSettings } from "@/components/settings/settings-context";

/**
 * A link that opens the Settings pop-up at `section` when the shell is there, and otherwise goes to `href` (the screen the section embeds, which stays
 * reachable at its own address). Modified clicks (new tab) keep the plain link behaviour.
 */
export function SettingsLink({ section, over, alone, onClick, ...props }: Omit<ComponentProps<typeof Link>, "prefetch"> & { section: SettingsSectionId; /** The sheet this link sits in stays open under the pop-up, so its history entry stays its own. */ over?: boolean; /** On a phone, Back closes the pop-up instead of showing the Settings list. */ alone?: boolean }) {
  const settings = useSettings();
  return <Link prefetch={false} {...props} data-settings-link={settings ? "" : undefined} onPointerEnter={(event) => { settings?.warm(); props.onPointerEnter?.(event); }} onTouchStart={(event) => { settings?.warm(); props.onTouchStart?.(event); }} onFocus={(event) => { settings?.warm(); props.onFocus?.(event); }} onClick={(event) => {
    onClick?.(event);
    if (!settings || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); settings.open(section, event.currentTarget, over, alone);
  }} />;
}
