import { describe, expect, it } from "vitest";
import { activeFilterCount, categoryIcons, clearFilters, discoverListingStatus, filtersToParams, hasAnyFilter, languageName, listingPrice, parseFilters, publicHref, reviewTone, saveKey, syncDiscoverItems } from "../../src/lib/discover-ui";
import { discoverCategories, discoverSorts, discoverTypes, reviewStates } from "../../src/lib/discover-taxonomy";
import { parseSearch } from "../../src/server/discover/public";

describe("discover screen helpers", () => {
  it("parses the page URL leniently: unknown or malformed values are dropped, not an error", () => {
    expect(parseFilters({})).toEqual({ sort: "relevance" });
    expect(parseFilters({ q: "  grace  ", type: "course", category: "prayer", language: "es", free: "1", sort: "newest" })).toEqual({ q: "grace", type: "course", category: "prayer", language: "es", free: true, sort: "newest" });
    expect(parseFilters({ type: "video", category: "nope", language: "en-US", free: "yes", sort: "hot" })).toEqual({ sort: "relevance" });
    expect(parseFilters({ free: "0" })).toMatchObject({ free: false });
    expect(parseFilters({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseFilters({ type: ["course", "product"] })).toMatchObject({ type: "course" });
  });
  it("builds a query string the server accepts, with the defaults left out", () => {
    expect(filtersToParams({ sort: "relevance" }).toString()).toBe("");
    const full = filtersToParams({ q: "bible study", type: "community", category: "bible_study", language: "en", free: true, sort: "price_asc" }, "MjQ");
    const parsed = parseSearch(full);
    expect(parsed).toMatchObject({ q: "bible study", type: "community", category: "bible_study", language: "en", free: true, sort: "price_asc", cursor: "MjQ" });
    expect(parseSearch(filtersToParams({ free: false, sort: "newest" }))).toMatchObject({ free: false, sort: "newest" });
  });
  it("parses the price and newest sorts on the page and in the API, and keeps them in the URL", () => {
    for (const sort of ["newest", "price_asc", "price_desc"] as const) {
      expect(parseFilters({ sort })).toEqual({ sort });
      expect(filtersToParams({ sort }).toString()).toBe(`sort=${sort}`);
      expect(parseSearch(new URLSearchParams({ sort }))).toMatchObject({ sort });
    }
    expect(discoverSorts).toEqual(["relevance", "newest", "price_asc", "price_desc"]);
    expect(() => parseSearch(new URLSearchParams({ sort: "price" }))).toThrow();
    expect(() => parseSearch(new URLSearchParams({ sort: "PRICE_ASC" }))).toThrow();
  });
  it("opens old links: the retired name sort becomes relevance on the page and in the API, and every old filter still parses", () => {
    expect(parseFilters({ sort: "name" })).toEqual({ sort: "relevance" });
    expect(filtersToParams(parseFilters({ sort: "name" })).toString()).toBe("");
    expect(parseSearch(new URLSearchParams({ sort: "name" }))).toMatchObject({ sort: "relevance" });
    expect(() => parseSearch(new URLSearchParams({ sort: "constructor" }))).toThrow();
    expect(parseFilters({ sort: "constructor" })).toEqual({ sort: "relevance" });
    // A link from before the change, with every filter, gives the same search (the sort falls back to relevance).
    const old = { q: "grace", type: "course", category: "prayer", language: "es", free: "0", sort: "name" };
    expect(parseFilters(old)).toEqual({ q: "grace", type: "course", category: "prayer", language: "es", free: false, sort: "relevance" });
    expect(parseSearch(new URLSearchParams(old))).toMatchObject({ q: "grace", type: "course", category: "prayer", language: "es", free: false, sort: "relevance" });
    // The shelves' "See all" links (newest, free) still round-trip.
    expect(parseFilters(Object.fromEntries(filtersToParams({ type: "course", sort: "newest" })))).toEqual({ type: "course", sort: "newest" });
    expect(parseFilters(Object.fromEntries(filtersToParams({ free: true, sort: "relevance" })))).toEqual({ free: true, sort: "relevance" });
  });
  it("carries Saved in the page URL and the API, and refuses other values", () => {
    expect(parseFilters({ saved: "1" })).toEqual({ saved: true, sort: "relevance" });
    expect(parseFilters({ saved: "yes" })).toEqual({ sort: "relevance" });
    expect(filtersToParams({ saved: true, sort: "price_desc" }).toString()).toBe("saved=1&sort=price_desc");
    expect(parseSearch(new URLSearchParams({ saved: "1" }))).toMatchObject({ saved: true });
    expect(parseSearch(new URLSearchParams())).not.toHaveProperty("saved");
    expect(() => parseSearch(new URLSearchParams({ saved: "0" }))).toThrow();
    expect(hasAnyFilter({ saved: true, sort: "relevance" })).toBe(true);
    expect(clearFilters({ q: "grace", type: "course", category: "prayer", language: "es", free: true, saved: true, sort: "newest" })).toEqual({ q: "grace", type: "course", sort: "newest" });
  });
  it("shows Free where it is free and never an amount while selling is closed", () => {
    expect(listingPrice({ free: true, priceCents: 0, currency: null }, "Free")).toBe("Free");
    for (const paid of [{ free: false, priceCents: 4900, currency: "EUR" }, { free: false, priceCents: null, currency: null }, { free: false }]) expect(listingPrice(paid, "Free")).toBeNull();
    expect(saveKey({ type: "course", id: "abc" })).toBe("course:abc");
  });
  it("round-trips every filter through the URL", () => {
    for (const type of discoverTypes) for (const category of discoverCategories) {
      const filters = { type, category, sort: "relevance" as const };
      expect(parseFilters(Object.fromEntries(filtersToParams(filters)))).toEqual(filters);
    }
  });
  it("counts the filters behind the popover badge, not the search, type or sort", () => {
    expect(activeFilterCount({ sort: "newest", q: "a", type: "course" })).toBe(0);
    expect(activeFilterCount({ sort: "relevance", category: "youth", language: "en", free: true })).toBe(3);
    expect(hasAnyFilter({ sort: "price_desc" })).toBe(false);
    expect(hasAnyFilter({ sort: "relevance", q: "a" })).toBe(true);
  });
  it("links each type to its public page", () => {
    expect(publicHref({ type: "community", slug: "grace-study" })).toBe("/communities/grace-study");
    expect(publicHref({ type: "course", slug: "grace-study" })).toBe("/courses/grace-study");
    expect(publicHref({ type: "product", slug: "grace-study" })).toBe("/products/grace-study");
  });
  it("has an icon for every category, a tone for every review state and names languages", () => {
    for (const key of discoverCategories) expect(categoryIcons[key], key).toBeDefined();
    expect(reviewStates.map((state) => reviewTone(state))).toEqual(["neutral", "pending", "success", "danger", "warning"]);
    expect(reviewTone("something-new")).toBe("neutral");
    expect(languageName("es")).toBe("Spanish");
    expect(languageName("zz-not-a-code!")).toBeTruthy();
  });
  it("reports the truthful owner-facing Discover listing status for every missing requirement", () => {
    expect(discoverListingStatus({ eligible: false, optIn: true, listed: false, reviewState: "approved" })).toEqual({ badge: "not_requested", message: "needsPublished" });
    expect(discoverListingStatus({ eligible: true, optIn: false, listed: false, reviewState: "approved" })).toEqual({ badge: "not_requested", message: "optedOut" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: true, reviewState: "pending", materialChange: true })).toEqual({ badge: "pending", message: "materialPending" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: true, reviewState: "approved", materialChange: true })).toEqual({ badge: "pending", message: "materialPending" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: true, reviewState: "pending", materialChange: false })).toEqual({ badge: "pending", message: "pending" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: true, reviewState: "not_requested" })).toEqual({ badge: "not_requested", message: "pending" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: true, reviewState: "approved", materialChange: false })).toEqual({ badge: "approved", message: "approved" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: false, reviewState: "approved" })).toEqual({ badge: "not_requested", message: "notSynced" });
    expect(discoverListingStatus({ eligible: true, optIn: true, listed: false, reviewState: "rejected" })).toEqual({ badge: "rejected", message: "rejected" });
    expect(discoverListingStatus({ eligible: false, optIn: false, listed: false, reviewState: "suspended" })).toEqual({ badge: "suspended", message: "suspended" });
  });
  it("merges a refreshed first page without clobbering appended pagination or reviving removed items", () => {
    const a1 = { type: "community" as const, id: "a", name: "Old A" };
    const b1 = { type: "course" as const, id: "b", name: "B" };
    const c2 = { type: "product" as const, id: "c", name: "C" };
    const a2 = { type: "community" as const, id: "a", name: "New A" };
    const d1 = { type: "course" as const, id: "d", name: "D" };
    // Page 1 only: replaces with refreshed page 1 (renames A, removes B, adds D)
    expect(syncDiscoverItems([a1, b1], [a2, d1], [a1, b1])).toEqual([a2, d1]);
    // With page 2 appended (C): updates A, removes B, adds D, preserves C without duplicating D if it moved onto page 1
    expect(syncDiscoverItems([a1, b1], [a2, d1], [a1, b1, c2, d1])).toEqual([a2, d1, c2]);
  });
});

