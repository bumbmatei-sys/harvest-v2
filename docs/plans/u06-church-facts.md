# Church languages and accessibility (migration 0310)

Decided 23 Dec 2026. Build after #846 and the one Settings church form (U05) are in. Nothing here is built yet.

## Facts

Both public, both optional, both from closed lists.

- **Languages:** the codes already used for minister profiles (`languageCodes`), up to 10.
- **Accessibility:** step-free entrance, accessible toilet, hearing support, parking.

Programs get no field: a church's public events, courses and communities show them.

## Steps

1. **Data (0310):** two fields in `ministry_profile_fields` (`languages`, `accessibility`), public or not like the other facts; extend the field-name check; add both to the directory card, the public search result and the fingerprint only if staff should re-check them (proposed: no, they do not identify the church).
2. **Form:** two multi-selects in the Settings church form, saved through the existing profile save.
3. **Church page:** one "Good to know" section, shown only when something is set.
4. **Filters:** two more closed-list choices in the Churches filter sheet, asked of `church_directory_nearby` and `church_directory_map` beside denomination and service day. Accessibility choices combine with AND.
5. **Tests:** closed lists refuse other values; a non-public fact never shows or filters; form, page and filters at 390 and 1440, light and dark.
