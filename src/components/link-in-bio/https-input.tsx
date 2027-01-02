/** Harvest-owned composition of shadcn InputGroup: a web address field whose https:// is fixed. No kit code. */
"use client";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { bioLimits } from "@/lib/link-in-bio";

const scheme = "https://";
/** What was typed or pasted, as a whole address: a pasted https:// is not doubled, nothing typed stays empty. Another scheme stays, so the field says it is wrong. */
export function httpsAddressOf(typed: string) {
  const rest = typed.replace(/^\s*(https:\/\/)+/i, "");
  return rest ? `${scheme}${rest}` : "";
}

export function HttpsInput({ value, onChange, onDone, ...props }: Omit<React.ComponentProps<typeof InputGroupInput>, "value" | "onChange" | "onBlur" | "type"> & {
  /** The whole address. */ value: string; onChange: (address: string) => void; /** The field was left with an address in it. */ onDone?: (address: string) => void;
}) {
  return <InputGroup className="h-11">
    <InputGroupAddon><InputGroupText dir="ltr">{scheme}</InputGroupText></InputGroupAddon>
    <InputGroupInput {...props} type="text" inputMode="url" dir="ltr" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11" maxLength={bioLimits.url - scheme.length}
      value={value.replace(/^https:\/\//i, "")} onChange={(event) => onChange(httpsAddressOf(event.target.value))}
      onBlur={(event) => { const address = httpsAddressOf(event.target.value); if (address) onDone?.(address); }} />
  </InputGroup>;
}
