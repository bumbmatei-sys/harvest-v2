/**
 * An invisible 44px tap area around a small control below 1024px (the drawn size is unchanged). Use it only where each control sits in its own row of
 * at least 44px, so neighbouring tap areas never overlap; dense lists make the row itself the target instead.
 */
export const tapArea = {
  switch: "relative after:absolute after:-inset-x-1.5 after:-inset-y-[13px] after:content-[''] lg:after:hidden",
  box: "relative after:absolute after:-inset-3.5 after:content-[''] lg:after:hidden",
} as const;
