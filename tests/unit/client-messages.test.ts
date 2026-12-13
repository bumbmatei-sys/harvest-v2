import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogue, computeClientMessages, generatedFile, inspectClientUsage, layoutProblems, messagePath, minimalPaths, render } from "../../scripts/i18n/client-messages";
import type { AbstractIntlMessages } from "next-intl";
import { mergeMessages, pickMessages } from "@/i18n/pick-messages";
import { requestError, sharedMessage } from "@/i18n/errors";
import { errorMessage, message } from "@/i18n/messages";

describe("browser message namespaces (Phase 8 speed)", () => {
  const map = computeClientMessages();

  it("browser code uses only patterns the namespace scan can read", () => {
    expect(map.problems).toEqual([]);
  });

  it("the committed map is current", () => {
    expect(readFileSync(generatedFile, "utf8"), "run npx tsx scripts/i18n/client-messages.ts").toBe(render(map));
  });

  it("every scope folder's layout hands the browser its scope", () => {
    expect(layoutProblems(map), "run npx tsx scripts/i18n/client-messages.ts").toEqual([]);
  });

  it("the shell and a section get far less than the whole catalogue, and every path exists", () => {
    const messages = catalogue();
    const size = (paths: readonly string[]) => JSON.stringify(pickMessages(messages as AbstractIntlMessages, paths)).length;
    const all = JSON.stringify(messages).length;
    expect(size(map.root)).toBeLessThan(all / 4);
    expect(size([...map.root, ...map.scopes["workspaces/[tenantId]/crm"]])).toBeLessThan(all / 2);
    for (const path of [...map.root, ...Object.values(map.scopes).flat()]) expect(messagePath(path, messages)).toBe(path);
  });

  it("reads the namespace of a literal and keeps the widest path", () => {
    const messages = { Crm: { tasks: { title: "Tasks" }, people: "People" }, Events: { cover: { label: "Cover" } } };
    expect(messagePath("Crm", messages)).toBe("Crm");
    expect(messagePath("Crm.tasks.", messages)).toBe("Crm.tasks");
    expect(messagePath("Events.cover.label", messages)).toBe("Events.cover.label");
    expect(messagePath("Events.ics", messages)).toBe("Events");
    expect(messagePath("crm", messages)).toBeUndefined();
    expect(minimalPaths(["Crm.tasks", "Crm", "Events.cover", "Events.cover.label"])).toEqual(["Crm", "Events.cover"]);
    expect(minimalPaths(["Crm.tasks", "Deals"], ["Crm"])).toEqual(["Deals"]);
  });

  it("refuses browser patterns that would need the whole catalogue", () => {
    const rules = (text: string, file = "src/components/x.tsx") => inspectClientUsage(file, text).map((item) => item.rule);
    expect(rules('const t = useTranslations("Crm");')).toEqual([]);
    expect(rules("const t = useTranslations();")).toHaveLength(1);
    expect(rules("const t = useTranslations(name);")).toHaveLength(1);
    expect(rules("const t = useTranslations(namespace);", "src/components/events/month-calendar.tsx")).toEqual([]);
    expect(rules('import { message } from "@/i18n/messages";')).toHaveLength(1);
    expect(rules('import { message } from "../../i18n/messages";')).toHaveLength(1);
    expect(rules('import en from "../../messages/en.json";')).toHaveLength(1);
    expect(rules("const all = useMessages();")).toHaveLength(1);
  });
});

describe("picking and merging messages", () => {
  const messages = { Crm: { tasks: { title: "Tasks" }, people: "People" }, Deals: { title: "Deals" } };

  it("picks whole namespaces and parts of them", () => {
    expect(pickMessages(messages, ["Deals", "Crm.tasks", "Missing.key"])).toEqual({ Deals: { title: "Deals" }, Crm: { tasks: { title: "Tasks" } } });
  });

  it("adds a section's paths into the shell's at every level", () => {
    const root = pickMessages(messages, ["Crm.tasks"]), section = pickMessages(messages, ["Crm.people", "Deals"]);
    expect(mergeMessages(root, section)).toEqual(messages);
    expect(root).toEqual({ Crm: { tasks: { title: "Tasks" } } });
  });
});

describe("the browser's error text matches the server's", () => {
  it("translates a shared key exactly like message()", () => {
    expect(sharedMessage("Errors.couldNotConnectPleaseTryAgain")).toBe(message("Errors.couldNotConnectPleaseTryAgain"));
    expect(sharedMessage("NewsletterEmail.unsubscribe")).toBe(message("NewsletterEmail.unsubscribe"));
  });

  it("maps known service errors, sign-in codes and unknown text like errorMessage()", () => {
    const known = message("Errors.workspaceAccessDenied");
    for (const error of [known, { message: known }, { code: "INVALID_OTP" }, { code: "OTP_EXPIRED" }, "database said no", undefined])
      expect(requestError(error)).toBe(errorMessage(error));
    expect(requestError("database said no", "Errors.somethingWentWrongPleaseTryAgain")).toBe(errorMessage("database said no", "Errors.somethingWentWrongPleaseTryAgain"));
    expect(requestError("database said no", { text: "Could not save" })).toBe("Could not save");
    expect(requestError(known, { text: "Could not save" })).toBe(known);
  });
});
