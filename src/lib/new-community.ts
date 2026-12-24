import type { useRequest } from "@/hooks/use-request";
import { communitySlugPattern, suggestSlug } from "@/lib/community-editor";

/** The name-only "New community" of a picker: a draft with an address made from the name, a suffix added when it is taken. */
export async function newCommunity(request: ReturnType<typeof useRequest>, base: string, name: string) {
  const address = suggestSlug(name), slug = communitySlugPattern.test(address) ? address.slice(0, 42) : "community";
  const make = (at: string) => request<{ id: string }>(base, { method: "POST", body: { name, slug: at } });
  const made = await make(slug);
  const result = !made.ok && made.status === 409 ? await make(`${slug}-${crypto.randomUUID().slice(0, 5)}`) : made;
  return result.ok ? { ...result, slug } : result;
}
