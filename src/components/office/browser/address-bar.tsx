/** Derived from Shadcn UI Kit item input-group4 (free), registry retrieved 2026-12-11, approved 2026-12-11 (Office browser). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { StarIcon } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { addressFieldText, browserAddress, browserHost, typedScheme } from "@/lib/office/browser";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * The address bar: input-group4's https:// prefix field (hidden while the text carries its own scheme, such as an http address) and its star toggle. Enter loads the address; only http(s) addresses are accepted (a bare
 * domain gets https:// added), anything else shows "Enter a web address" under the field. The star bookmarks or un-bookmarks the loaded address.
 */
export function AddressBar({ address, bookmarked, onLoad, onToggleBookmark, busy = false, className }: {
  address: string | null; bookmarked: boolean; onLoad: (address: string) => void; onToggleBookmark: () => void; busy?: boolean; className?: string;
}) {
  const t = useTranslations("OfficeBrowser");
  const [query, setQuery] = React.useState(() => addressFieldText(address));
  const [shown, setShown] = React.useState(address);
  const [error, setError] = React.useState(false);
  // Phones show only the site's name, centred, until the field is used.
  const [typing, setTyping] = React.useState(false), phone = useIsMobile();
  const siteName = phone && !typing && !error && address && query === addressFieldText(address) ? browserHost(address) : null;
  const errorId = React.useId();
  // A new address (another tab, back, forward, a bookmark) replaces what the field shows.
  if (shown !== address) { setShown(address); setQuery(addressFieldText(address)); setError(false); }
  // The https:// prefix hides while the text carries its own scheme (an http address, or a pasted full address), so no scheme shows twice.
  const prefixed = !typedScheme(query);

  return (
    <form
      className={cn("grid min-w-0 flex-1 gap-1", className)}
      role="search"
      aria-label={t("address")}
      onSubmit={(event) => {
        event.preventDefault();
        const next = browserAddress(query);
        if (!next) { setError(true); return; }
        setError(false);
        setQuery(addressFieldText(next));
        onLoad(next);
        // Phones: the keyboard closes and the short site name shows.
        if (phone) (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <InputGroup className="shadow-soft h-9 rounded-full bg-card max-lg:h-[45px] max-lg:pr-1!" data-testid="browser-address">
        {prefixed && !siteName && (
          <InputGroupAddon>
            <InputGroupText data-testid="browser-address-scheme">{t("httpsPrefix")}</InputGroupText>
          </InputGroupAddon>
        )}
        <InputGroupInput
          value={siteName ?? query}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onChange={(event) => { setQuery(event.target.value); if (error) setError(false); }}
          placeholder={t("addressPlaceholder")}
          className={cn("max-lg:h-11", prefixed && !siteName && "pl-0.5!", siteName && "pl-11! text-center")}
          aria-label={t("address")}
          aria-invalid={error || undefined}
          aria-describedby={error ? errorId : undefined}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          data-testid="browser-address-input"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={bookmarked ? t("removeBookmarkStar") : t("addBookmark")}
            aria-pressed={bookmarked}
            disabled={!address || busy}
            onClick={onToggleBookmark}
            className="aria-pressed:text-foreground aria-pressed:[&_svg]:fill-current max-lg:size-11 rounded-full"
            data-testid="browser-star"
          >
            <StarIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {error && <p id={errorId} role="alert" className="text-destructive px-3 text-sm max-lg:pt-1" data-testid="browser-address-error">{t("addressError")}</p>}
    </form>
  );
}
