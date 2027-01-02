import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildForm, formDefinitionSchema, type FormText } from "../../src/lib/crm-forms";
import { message } from "../../src/i18n/messages";

const root = resolve(import.meta.dirname, "../..");
const editorSource = () => readFileSync(resolve(root, "src/components/crm/forms/form-editor.tsx"), "utf8");
const listSource = () => readFileSync(resolve(root, "src/components/crm/forms/forms-list.tsx"), "utf8");
const text: FormText = (key, values) => message(`CrmForms.${key}` as Parameters<typeof message>[0], values);

describe("U03-11 computer form builder", () => {
  it("1. hides answers count and Draft label while building on a computer, keeping published state and Answers in the … menu", () => {
    const src = editorSource();
    // Answers count link is hidden while building (tab !== "build") for CRM forms.
    expect(src).toMatch(/tab\s*!==\s*"build"\s*&&\s*<Link[^>]*\/answers[^>]*data-responses/);
    // Draft badge is hidden while building, while published (incl. unpublished changes) and retired remain visible.
    expect(src).toMatch(/\(publication\s*!==\s*null\s*\|\|\s*tab\s*!==\s*"build"\)\s*&&\s*<Badge[^>]*data-publication-state/);
    // Desktop … menu is always rendered (not gated behind pinned !== undefined) and links to answers.
    expect(src).not.toMatch(/pinned\s*!==\s*undefined\s*&&\s*<DropdownMenu><DropdownMenuTrigger[^>]*><Button[^>]*data-form-more-desktop/);
    expect(src).toMatch(/data-form-more-desktop/);
    expect(src).toMatch(/data-form-answers-link/);
  });

  it("2. moves the end page into Settings on computer too without dropping or renaming saved fields", () => {
    const src = editorSource();
    // No Start page / End page rail left on Build.
    expect(src).not.toContain("data-page-rail");
    expect(src).not.toContain("lg:grid-cols-[11rem_minmax(0,1fr)]");
    // Settings always receives endPage (not gated by mobile ?).
    expect(src).not.toMatch(/endPage=\{mobile\s*\?/);
    expect(src).toMatch(/endPage=\{\{\s*title:\s*t\("pages\.end"\),\s*fields:\s*endFields\s*\}\}/);
    // Saved endTitle and endBody remain intact in the schema.
    const form = buildForm("contact", { type: "people" }, text, "2027-01-02T00:00:00.000Z");
    const custom = { ...form, endTitle: "Thanks, {name}!", endBody: "We will reply soon." };
    const parsed = formDefinitionSchema.safeParse(custom);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.endTitle).toBe("Thanks, {name}!");
      expect(parsed.data.endBody).toBe("We will reply soon.");
    }
  });

  it("3. moves Undo/Redo into the … menu and adds Duplicate and Favorite on both phone and computer", () => {
    const src = editorSource();
    const list = listSource();
    // Shared form preferences hook reused by both forms-list and form-editor.
    expect(src).toContain("useFormPrefs");
    expect(list).toContain("useFormPrefs");
    // Header no longer has standalone Undo/Redo icon buttons outside the … menu.
    const headerMatch = src.match(/<header[\s\S]*?<\/header>/);
    expect(headerMatch).not.toBeNull();
    expect(headerMatch![0]).not.toContain("setHistory(undo)");
    expect(headerMatch![0]).not.toContain("setHistory(redo)");
    // Reuses existing duplicate endpoint.
    expect(src).toContain("/crm/forms/${formId}/duplicate");
    // Both phone (data-form-more) and desktop (data-form-more-desktop) menus share the actions (Undo, Redo, Favorite, Duplicate).
    const undoMatches = src.match(/setHistory\(undo\)/g) ?? [];
    const redoMatches = src.match(/setHistory\(redo\)/g) ?? [];
    const favMatches = src.match(/favorite\(formId\)/g) ?? [];
    const dupMatches = src.match(/duplicate\(\)/g) ?? [];
    expect(undoMatches.length).toBeGreaterThanOrEqual(1);
    expect(redoMatches.length).toBeGreaterThanOrEqual(1);
    expect(favMatches.length).toBeGreaterThanOrEqual(1);
    expect(dupMatches.length).toBeGreaterThanOrEqual(1);
    // Phone bar and desktop bar both render the shared menu items helper.
    expect(src).toContain("{moreMenuItems");
    const menuUses = src.match(/\{moreMenuItems/g) ?? [];
    expect(menuUses.length).toBeGreaterThanOrEqual(2);
  });

  it("4. forms-list passes Favorite, Answers, and Duplicate options into ToolRows for phone long press", () => {
    const list = listSource();
    expect(list).toContain("<ToolRows app=\"forms\"");
    expect(list).toMatch(/id:\s*"favorite"/);
    expect(list).toMatch(/id:\s*"answers"/);
    expect(list).toMatch(/id:\s*"duplicate"/);
  });
});
