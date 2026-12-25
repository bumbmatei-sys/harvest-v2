"use client";
import { Button } from "@/components/ui/button";
import { signOut as signOutDevice } from "@/lib/sign-out";

/** A staff page read needs a recent sign-in: sign out on this device and come back to `next`. */
export function SignInAgain({ label, next }: { label: string; next: string }) {
  async function again() { if (await signOutDevice(undefined, { force: true }).catch(() => undefined) === null) return; window.location.replace(`/sign-in?next=${encodeURIComponent(next)}`); }
  return <Button type="button" className="min-h-11" onClick={() => void again()}>{label}</Button>;
}
