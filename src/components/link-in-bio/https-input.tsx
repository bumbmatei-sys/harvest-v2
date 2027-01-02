/** Harvest-owned composition of shadcn InputGroup: a web address field whose https:// is fixed. No kit code. */
"use client";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { bioLimits } from "@/lib/link-in-bio";

const scheme = "https://";
/**
 * What was typed or pasted, as a whole address: spaces round it go, a pasted https:// is not doubled, nothing typed stays empty. Another scheme stays, so the field
 * says it is wrong; `upgrade` turns http:// into https:// (a video site answers on both).
 */
export function httpsAddressOf(typed: string, upgrade = false) {
  const rest = typed.trim().replace(upgrade ? /^(https?:\/\/)+/i : /^(https:\/\/)+/i, "");
  return rest ? `${scheme}${rest}` : "";
}

export function HttpsInput({ value, onChange, onDone, upgrade = false, ...props }: Omit<React.ComponentProps<typeof InputGroupInput>, "value" | "onChange" | "onBlur" | "type"> & {
  /** The whole address. */ value: string; onChange: (address: string) => void; /** The field was left with an address in it. */ onDone?: (address: string) => void; /** Also take http:// for https://. */ upgrade?: boolean;
}) {
  return <InputGroup className="h-11">
    <InputGroupAddon><InputGroupText dir="ltr">{scheme}</InputGroupText></InputGroupAddon>
    <InputGroupInput {...props} type="text" inputMode="url" dir="ltr" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11"
      // The limit counts a pasted scheme too, so a whole address is never cut short; one typed past it is refused by the check.
      maxLength={bioLimits.url}
      value={value.replace(/^https:\/\//i, "")} onChange={(event) => onChange(httpsAddressOf(event.target.value, upgrade))}
      onBlur={(event) => { const address = httpsAddressOf(event.target.value, upgrade); if (address) onDone?.(address); }} />
  </InputGroup>;
}
