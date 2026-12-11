import { describe, expect, it, vi } from "vitest";
import { csvToHtml, driveImportLimits, driveMime, DriveImportError, exportToDoc, importableKind, importTitle, slimHtml } from "../../src/lib/docs-drive-import";
import { docText } from "../../src/lib/docs";
import { FakeOfficeProvider } from "../../src/server/office-provider/fake-provider";
import { OFFICE_FILE_EXPORT_ENABLED, fileExportsOn } from "../../src/server/office-provider/connections";
import { ZernioOfficeAdapter } from "../../src/server/office-provider/zernio-adapter";
import { officeEvidence } from "../../src/server/office-provider/capabilities";

vi.mock("server-only", () => ({}));
const types = (content: { content?: { type: string }[] }) => (content.content ?? []).map((node) => node.type);

describe("drive import file types", () => {
  it("offers documents and spreadsheets only", () => {
    expect(importableKind(driveMime.googleDoc)).toBe("document");
    expect(importableKind(driveMime.word)).toBe("document");
    expect(importableKind(driveMime.googleSheet)).toBe("spreadsheet");
    expect(importableKind(`${driveMime.excel}; charset=binary`)).toBe("spreadsheet");
    for (const other of ["text/plain", "image/png", "application/pdf", null, undefined, ""]) expect(importableKind(other)).toBeNull();
  });
  it("names the doc after the file without its extension", () => {
    expect(importTitle("Service plan.docx")).toBe("Service plan");
    expect(importTitle("  Rota.xlsx ")).toBe("Rota");
    expect(importTitle("x".repeat(300))).toHaveLength(200);
  });
});

describe("export conversion", () => {
  it("drops head, styles, scripts and attributes, then sanitises the blocks", () => {
    const html = `<html><head><title>T</title><style>.c{color:red}</style></head><body><!-- note --><h1 class="c" id="h">Plan</h1><p onclick="x()">Hello <b>all</b> <a href="javascript:alert(1)">bad</a> <a href="https://example.test">ok</a></p><script>alert(1)</script><img src="https://example.test/x.png"></body></html>`;
    expect(slimHtml(html)).not.toMatch(/<style|<script|class=| id=|note|<head/);
    const { title, content } = exportToDoc({ name: "Plan.docx", format: "html", text: html });
    expect(title).toBe("Plan");
    expect(types(content)).toEqual(["heading", "paragraph"]);
    const json = JSON.stringify(content);
    expect(json).not.toMatch(/javascript|script|onclick|x\.png/);
    expect(json).toContain("https://example.test");
    expect(docText(content)).toContain("Hello all");
  });
  it("turns a CSV export into one table with a header row", () => {
    const html = csvToHtml("﻿Name,Role\n\"Person, A\",<b>Greeter</b>\n\n");
    expect(html).toBe("<table><tr><th>Name</th><th>Role</th></tr><tr><td>Person, A</td><td>&lt;b&gt;Greeter&lt;/b&gt;</td></tr></table>");
    const { content } = exportToDoc({ name: "Rota.xlsx", format: "csv", text: "Name,Role\nA,B\n" });
    expect(types(content)).toEqual(["table"]);
    expect(JSON.stringify(content)).toContain("tableHeader");
  });
  it("keeps the first 200 rows and 20 columns of a spreadsheet", () => {
    const row = Array.from({ length: 30 }, (_, i) => `c${i}`).join(",");
    const html = csvToHtml(Array.from({ length: 500 }, () => row).join("\n"));
    expect(html.match(/<tr>/g)).toHaveLength(driveImportLimits.rows);
    expect(html.split("</tr>")[0].match(/<th>/g)).toHaveLength(driveImportLimits.columns);
  });
  it("refuses an export over 5 MB and an unreadable CSV", () => {
    const big = "<p>" + "a".repeat(driveImportLimits.exportBytes) + "</p>";
    expect(() => exportToDoc({ name: "Big", format: "html", text: big })).toThrow(DriveImportError);
    try { exportToDoc({ name: "Big", format: "html", text: big }); } catch (error) { expect((error as DriveImportError).reason).toBe("TOO_LARGE"); }
    // Under 5 MB but still over the editor's import size once slimmed.
    try { exportToDoc({ name: "Wide", format: "html", text: "<p>" + "b".repeat(1_200_000) + "</p>" }); throw new Error("expected refusal"); }
    catch (error) { expect((error as DriveImportError).reason).toBe("TOO_LARGE"); }
    try { exportToDoc({ name: "Bad", format: "csv", text: "a,\"b\n" }); throw new Error("expected refusal"); }
    catch (error) { expect((error as DriveImportError).reason).toBe("INVALID"); }
  });
  it("strips in linear time: 1 MB of unclosed openers converts or is refused well under a second", () => {
    for (const piece of ["<style ", "<head ", "<!--", "<script>", "</style", " class=\"", "<p>a<style>b</style>"]) {
      const text = piece.repeat(Math.ceil(1_000_000 / piece.length));
      const started = performance.now();
      try { exportToDoc({ name: "Hostile", format: "html", text }); } catch (error) { expect(error, piece).toBeInstanceOf(DriveImportError); }
      expect(performance.now() - started, piece).toBeLessThan(1000);
    }
  });
  it("keeps the text around closed blocks and drops an unclosed block to the end", () => {
    expect(slimHtml("<p>a</p><STYLE type=x>b</style ><p>c</p><!-- d --><p>e</p>")).toBe("<p>a</p><p>c</p><p>e</p>");
    expect(slimHtml("<p>keep</p><script>never closed <p>gone</p>")).toBe("<p>keep</p>");
    expect(slimHtml("<header>h</header><p>x</p>")).toBe("<header>h</header><p>x</p>");
  });
  it("gives an empty export one empty paragraph", () => {
    expect(exportToDoc({ name: "Empty", format: "html", text: "" }).content).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });
});

describe("provider export switch", () => {
  it("is off for real providers and on only for the gated synthetic provider", async () => {
    expect(OFFICE_FILE_EXPORT_ENABLED).toBe(false);
    expect(officeEvidence.googleDrive.exportFile).toBe("unverified");
    expect(officeEvidence.oneDrive.exportFile).toBe("unverified");
    const fake = new FakeOfficeProvider("secret");
    expect(fileExportsOn({ provider: fake, fileExports: true })).toBe(true);
    expect(fileExportsOn({ provider: fake })).toBe(false);
    const real = new ZernioOfficeAdapter();
    expect(fileExportsOn({ provider: real, fileExports: true })).toBe(false);
    await expect(real.exportFile()).rejects.toMatchObject({ code: "DISABLED" });
  });
  it("exports only seeded importable files of the synthetic demo drive", async () => {
    const now = () => new Date("2026-12-11T12:00:00Z"), credential = { secret: "secret" };
    const fake = new FakeOfficeProvider(credential.secret, now, true);
    const started = await fake.startConnect(credential, { attemptId: "a1", platform: "google", kind: "files" });
    const done = await fake.finishConnect(credential, { platform: "google", kind: "files", profileRef: started.profileRef, handoffRef: started.handoffRef });
    if (done.state !== "connected") throw new Error("expected connection");
    const account = { ref: done.accountRef, profileRef: started.profileRef, platform: "google" as const, kind: "files" as const };
    expect(await fake.exportFile(credential, account, "sample-doc")).toMatchObject({ name: "Service plan", format: "html" });
    expect(await fake.exportFile(credential, account, "sample-sheet")).toMatchObject({ name: "Volunteer rota", format: "csv" });
    await expect(fake.exportFile(credential, account, "sample-file")).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(fake.exportFile(credential, account, "missing")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
