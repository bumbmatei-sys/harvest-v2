"use client";
import { SaveClash } from "@/components/save-clash";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HandHeart, ImageUp, Lock, Trash2, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { SavedStatus } from "@/components/settings/saved-status";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { SettingsList } from "@/components/settings/settings-list";
import { useSoonRows } from "@/components/settings/soon-rows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAccountProfile } from "@/hooks/use-account-profile";
import { refreshMyPhoto } from "@/hooks/use-my-photo";
import { encodeProfilePhoto, PhotoEncodeError, photoFailure } from "@/lib/photo-encode";

const failureKey = { [photoFailure.unsupported]: "photoUnsupported", [photoFailure.unreadable]: "photoUnreadable", [photoFailure.tooLarge]: "photoTooLarge" } as const;

/**
 * Profile, as in the Settings reference: the photo (cropped and encoded as WebP in the browser), the Personal details card (display name, bio, city, country; saves by
 * itself) and Other profiles, which holds Community profiles while the person has a community profile to edit.
 */
export function ProfilePage({ communities, onOpen }: { communities: number | null; onOpen: (key: string) => void }) {
  const soon = useSoonRows(), t = useTranslations("SettingsScreens.personal"), list = useTranslations("SettingsDialog.screens"), router = useRouter(), input = useRef<HTMLInputElement>(null);
  const { state, change, flush, saving, nameMissing, clash, retry } = useAccountProfile();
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
      refreshMyPhoto();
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
      refreshMyPhoto();
      router.refresh();
    } catch { setProblem(t("photoFailed")); }
    finally { setBusy(false); }
  }
  const labels = { name: t("name"), bio: t("bio"), cityRegion: t("city"), country: t("country") } as Record<string, string>;
  return <div className="max-w-xl" data-settings-screen="profile">
    {clash && <SaveClash device theirs={clash.both.map((key) => ({ label: labels[key] ?? key, value: clash.values[key] ?? "" }))} onMine={() => clash.choose("mine")} onTheirs={() => clash.choose("theirs")} />}
    <div className="st-upload">
      <UserAvatar name={profile.name} image={image} className="size-[82px] text-[26px] ring-1 ring-[var(--st-line)] [&_[data-slot=avatar-fallback]]:bg-[var(--st-tile)]" />
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <div className="flex flex-wrap justify-center">
        <button type="button" className="st-textbtn" disabled={busy} onClick={() => input.current?.click()}><ImageUp aria-hidden="true" className="size-4" />{image ? t("changePhoto") : t("uploadPhoto")}</button>
        {image && <button type="button" className="st-textbtn st-danger" disabled={busy} onClick={() => void remove()}><Trash2 aria-hidden="true" className="size-4" />{t("removePhoto")}</button>}
      </div>
      {problem && <p role="alert" className="text-center text-sm text-destructive">{problem}</p>}
    </div>
    <FieldCard title={t("details")}>
      <CardField label={t("name")}>{(id) => <><Input id={id} value={profile.name} maxLength={100} autoComplete="name" required aria-invalid={nameMissing} aria-describedby={nameMissing ? `${id}-missing` : undefined} onChange={(event) => change({ name: event.target.value })} onBlur={flush} />
        {nameMissing && <p id={`${id}-missing`} role="alert" className="text-sm text-destructive">{t("nameMissing")}</p>}</>}</CardField>
      <CardField label={t("bio")}>{(id) => <Textarea id={id} value={profile.bio ?? ""} maxLength={500} placeholder={t("bioPlaceholder")} onChange={(event) => change({ bio: event.target.value })} onBlur={flush} />}</CardField>
      <CardField label={t("city")}>{(id) => <Input id={id} value={profile.cityRegion ?? ""} maxLength={200} autoComplete="address-level2" onChange={(event) => change({ cityRegion: event.target.value })} onBlur={flush} />}</CardField>
      <CardField label={t("country")}>{(id) => <Input id={id} value={profile.country ?? ""} maxLength={100} autoComplete="country-name" onChange={(event) => change({ country: event.target.value })} onBlur={flush} />}</CardField>
    </FieldCard>
    {!clash && <SavedStatus state={saving} silent={nameMissing && saving !== "error"} />}
    <SettingsList groups={[{ id: "other", label: t("otherProfiles"), rows: [
      ...(communities !== null && communities > 0 ? [{ id: "communities", kind: "open" as const, icon: UsersRound, label: list("profile/communities"), value: String(communities), onSelect: () => onOpen("profile/communities") }] : []),
      ...soon(HandHeart, ["servingProfile"]),
    ] }]} />
    <p className="st-note"><Lock aria-hidden="true" className="size-[15px]" />{t("separate")}</p>
  </div>;
}
