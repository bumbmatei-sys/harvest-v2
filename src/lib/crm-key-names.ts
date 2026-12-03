// HC-DEC5: the Cloudflare secret names that hold CRM contact-detail keys. Versions only ever increase (V1 ... V9);
// at most two of a family are configured at once. Used by worker settings and crm-contact-crypto.ts.
export const crmKeyFamilies = ["CRM_CONTACT_KEK", "CRM_LOOKUP_KEY"] as const;
export type CrmKeyFamily = typeof crmKeyFamilies[number];
export type CrmKeyName = `${CrmKeyFamily}_V${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
export type CrmKeyEnvironment = Partial<Record<CrmKeyName, string>>;
export const crmKeyNames = crmKeyFamilies.flatMap((family) =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map((version) => `${family}_V${version}` as CrmKeyName));
