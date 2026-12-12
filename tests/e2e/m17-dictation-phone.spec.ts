import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Harvest Mobile M17 (partial, founder approval 11 Dec 2026): dictation in the phone composer through the browser's own speech recognition. The Web
// Speech API is stubbed here (no microphone, nothing leaves the test); a browser without it shows no mic. Desktop 1440 is unchanged. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.M17_SHOTS ?? "docs/screenshots/m17-dictation";
const releaseAfter = releaseSocialConnectionsAfterEach();

/** A stand-in for the browser's SpeechRecognition: the test speaks through window.__speak(text, final) and ends with window.__silence(). */
const stub = () => {
  type Session = { onresult: ((event: unknown) => void) | null; onend: (() => void) | null; onerror: ((event: unknown) => void) | null };
  const sessions: Session[] = [];
  class FakeRecognition {
    lang = ""; continuous = false; interimResults = false;
    onresult: ((event: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((event: unknown) => void) | null = null;
    results: { 0: { transcript: string }; isFinal: boolean; length: 1 }[] = [];
    start() { sessions.push(this); (window as unknown as { __started: number }).__started = ((window as unknown as { __started?: number }).__started ?? 0) + 1; }
    stop() { this.onend?.(); }
    abort() { this.onend?.(); }
  }
  const w = window as unknown as Record<string, unknown>;
  w.SpeechRecognition = FakeRecognition;
  w.webkitSpeechRecognition = FakeRecognition;
  w.__speak = (text: string, final: boolean) => {
    const session = sessions.at(-1) as unknown as FakeRecognition;
    const last = session.results.at(-1);
    const index = last && !last.isFinal ? session.results.length - 1 : session.results.length;
    session.results[index] = { 0: { transcript: text }, isFinal: final, length: 1 };
    session.onresult?.({ resultIndex: index, results: session.results });
  };
  w.__silence = () => sessions.at(-1)?.onend?.();
};
const none = () => { const w = window as unknown as Record<string, unknown>; delete w.SpeechRecognition; delete w.webkitSpeechRecognition; };

async function audit(page: Page, name: string) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scroll`).toBe(true);
      // The mic is a 44px square (the phone tap size; Eden draws 40px).
      const box = await page.getByTestId("phone-dictation").getByRole("button").boundingBox();
      expect([Math.round(box!.width), Math.round(box!.height)], `${name} ${width} ${scheme} tap`).toEqual([44, 44]);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("phone composer dictation: the mic types what is said, stops, and is hidden where the browser has no speech recognition; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(stub);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`;
  for (const platform of ["facebook", "instagram"])
    expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).status()).toBe(201);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/social/compose`);
  const composer = page.getByTestId("phone-composer"), text = composer.getByRole("textbox", { name: "Post text" });
  await expect(composer).toBeVisible();
  const mic = composer.getByRole("button", { name: "Dictate" });
  await expect(mic).toBeVisible();
  // At the right of the first line of the text area (Eden 14).
  const [micBox, textBox] = [await mic.boundingBox(), await text.boundingBox()];
  expect(micBox!.x).toBeGreaterThan(textBox!.x + textBox!.width - 4);
  expect(Math.abs(micBox!.y - textBox!.y)).toBeLessThan(16);
  expect(Math.round(micBox!.width)).toBe(44);
  await audit(page, "composer");

  // Typed text stays; dictation adds after it, live, then the final words.
  await text.fill("Sunday worship at 10am.");
  await mic.click();
  const stopButton = composer.getByRole("button", { name: "Stop dictating" });
  await expect(stopButton).toHaveAttribute("aria-pressed", "true");
  await expect(composer.getByTestId("dictation-note")).toHaveText("Your browser may use its own speech service to turn your voice into text.");
  await page.evaluate(() => (window as unknown as { __speak: (t: string, f: boolean) => void }).__speak("all are", false));
  await expect(text).toHaveValue("Sunday worship at 10am. all are");
  await page.evaluate(() => (window as unknown as { __speak: (t: string, f: boolean) => void }).__speak("all are welcome", true));
  await expect(text).toHaveValue("Sunday worship at 10am. all are welcome");
  await audit(page, "listening");
  // The shared counter follows the dictated text (it is ordinary shared text).
  await expect(composer.getByTestId("phone-counter")).toHaveText(String("Sunday worship at 10am. all are welcome".length));
  await stopButton.click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(text).toHaveValue("Sunday worship at 10am. all are welcome");
  // The note shows the first time only.
  await mic.click();
  await expect(composer.getByRole("button", { name: "Stop dictating" })).toBeVisible();
  await expect(composer.getByTestId("dictation-note")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __silence: () => void }).__silence());
  await expect(mic).toHaveAttribute("aria-pressed", "false");

  // A browser without speech recognition: no mic, the rest of the composer as before.
  // Same person and ministry, in a browser without the API.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", storageState: await page.context().storageState() }), plain = await context.newPage();
  plain.on("pageerror", (error) => errors.push(error.message));
  await plain.addInitScript(none);
  await plain.goto(`/workspaces/${tenant}/social/compose`);
  await expect(plain.getByTestId("phone-composer").getByRole("textbox", { name: "Post text" })).toBeVisible();
  await expect(plain.getByTestId("phone-dictation")).toHaveCount(0);
  await plain.screenshot({ path: `${shots}/no-speech-390-light.png`, animations: "disabled" });
  await context.close();

  // Desktop 1440 keeps its composer: no phone composer, no mic.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/workspaces/${tenant}/social/compose`);
  await expect(page.getByRole("heading", { name: "Planner", level: 1 }).or(page.getByRole("heading", { level: 1 }).first())).toBeVisible();
  await expect(page.getByTestId("phone-composer")).toHaveCount(0);
  await expect(page.getByTestId("phone-dictation")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/desktop-1440.png`, animations: "disabled" });
  expect(errors).toEqual([]);
});
