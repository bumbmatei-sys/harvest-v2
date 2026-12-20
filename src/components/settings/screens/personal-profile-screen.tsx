"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { SavedStatus } from "@/components/settings/saved-status";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAccountProfile } from "@/hooks/use-account-profile";
import { encodeProfilePhoto, PhotoEncodeError, photoFailure } from "@/lib/photo-encode";

const failureKey = { [photoFailure.unsupported]: "photoUnsupported", [photoFailure.unreadable]: "photoUnreadable", [photoFailure.tooLarge]: "photoTooLarge" } as const;

/** Profile → Personal info: the photo (cropped and encoded as WebP in the browser), display name, bio, city and country. Saves by itself. */
export function PersonalProfileScreen() {
  const t = useTranslations("SettingsScreens.personal"), router = useRouter(), input = useRef<HTMLInputElement>(null);
  const { state, change, flush, saving, retry } = useAccountProfile();
  const [uploaded, setUploaded] = useState<string | null | undefined>(undefined), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  if (state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-24 w-24 rounded-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>;
  if (state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>;
  const { profile } = state, image = uploaded === undefined ? profile.image : uploaded;
  async function upload(file: File) {
    setBusy(true); setProblem(null);
    try {
      const blob = await encodeProfilePhoto(file);
      const response = await fetch("/api/account/photo", { method: "PUT", headers: { "Content-Type": "image/webp" }, body: blob });
      if (!response.ok) { setProblem(t("photoFailed")); return; }
      setUploaded(((await response.json()) as { image: string }).image);
      router.refresh();
    } catch (error) { setProblem(t(error instanceof PhotoEncodeError ? failureKey[error.reason] : "photoFailed")); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  async function remove() {
    setBusy(true); setProblem(null);
    try {
      const response = await fetch("/api/account/photo", { method: "DELETE" });
      if (!response.ok) { setProblem(t("photoFailed")); return; }
      setUploaded(null);
      router.refresh();
    } catch { setProblem(t("photoFailed")); }
    finally { setBusy(false); }
  }
  return <div className="max-w-xl space-y-6" data-settings-screen="profile/personal">
    <div className="flex flex-col items-center gap-3">
      <UserAvatar name={profile.name} image={image} className="size-20 text-2xl" />
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => input.current?.click()}><ImageUp aria-hidden="true" />{image ? t("changePhoto") : t("uploadPhoto")}</Button>
        {image && <Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive" disabled={busy} onClick={() => void remove()}><Trash2 aria-hidden="true" />{t("removePhoto")}</Button>}
      </div>
      {problem && <p role="alert" className="text-center text-sm text-destructive">{problem}</p>}
    </div>
    <div className="space-y-5">
      <Field><FieldLabel htmlFor="profile-name">{t("name")}</FieldLabel>
        <Input id="profile-name" className="min-h-11" value={profile.name} maxLength={100} autoComplete="name" required onChange={(event) => change({ name: event.target.value })} onBlur={flush} /></Field>
      <Field><FieldLabel htmlFor="profile-bio">{t("bio")}</FieldLabel>
        <Textarea id="profile-bio" className="min-h-24" value={profile.bio ?? ""} maxLength={500} placeholder={t("bioPlaceholder")} onChange={(event) => change({ bio: event.target.value })} onBlur={flush} /></Field>
      <Field><FieldLabel htmlFor="profile-city">{t("city")}</FieldLabel>
        <Input id="profile-city" className="min-h-11" value={profile.cityRegion ?? ""} maxLength={200} autoComplete="address-level2" onChange={(event) => change({ cityRegion: event.target.value })} onBlur={flush} /></Field>
      <Field><FieldLabel htmlFor="profile-country">{t("country")}</FieldLabel>
        <Input id="profile-country" className="min-h-11" value={profile.country ?? ""} maxLength={100} autoComplete="country-name" onChange={(event) => change({ country: event.target.value })} onBlur={flush} /></Field>
      <SavedStatus state={saving} />
    </div>
  </div>;
}
