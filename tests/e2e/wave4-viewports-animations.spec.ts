import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { saysWhichPage } from "./helpers/offline-page";

const axeTags = ["wcag2a", "wcag2aa", "wcag21aa"];
const viewports = [
  { width: 360, height: 800, label: "360" },
  { width: 412, height: 915, label: "412" },
  { width: 768, height: 1024, label: "768" },
  { width: 1024, height: 768, label: "1024" },
  { width: 1280, height: 800, label: "1280" },
  { width: 1440, height: 900, label: "1440" },
  { width: 1920, height: 1080, label: "1920" },
] as const;

const modes = ["light", "dark"] as const;
const reducedMotionModes = ["reduce", "no-preference"] as const;
const bodyDoc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

function trackErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  return {
    assertNone(contextLabel: string) {
      expect(pageErrors, `${contextLabel}: unexpected pageerror`).toEqual([]);
      expect(consoleErrors, `${contextLabel}: unexpected console.error`).toEqual([]);
    },
  };
}

async function createWorkspace(page: Page, name: string) {
  const response = await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { audience: "church", name },
  });
  expect(response.status()).toBe(201);
  const { tenantId } = (await response.json()) as { tenantId: string };
  return tenantId;
}

async function expectShellHealthy(page: Page, width: number, mode: (typeof modes)[number]) {
  await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
  await expect(page.locator("[data-shell-header]")).toBeVisible();

  if (width < 1024) {
    await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
  } else {
    await expect(page.locator('[data-shell-header] [data-sidebar="trigger"]')).toBeVisible();
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${width}px ${mode} has horizontal overflow`).toBeLessThanOrEqual(0);

  await settleForAxe(page);
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations, `${width}px ${mode} axe violations`).toEqual([]);
}

test("Wave 4 viewports (412px, 1920px, and spot checks) in light and dark mode", async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);

  await signIn(page);
  const tenantId = await createWorkspace(page, "Wave 4 Viewport Check");
  const peopleUrl = `/workspaces/${tenantId}/crm/people`;

  for (const mode of modes) {
    await page.goto(peopleUrl);
    await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(peopleUrl);
      await expectShellHealthy(page, vp.width, mode);
    }
  }

  errors.assertNone("Wave 4 viewports");
});

test("Wave 4 animation targets under reducedMotion reduce and no-preference", async ({ page }) => {
  test.setTimeout(300_000);
  const errors = trackErrors(page);

  await signIn(page);
  const tenantId = await createWorkspace(page, "Wave 4 Animation Check");
  const base = `/workspaces/${tenantId}`;

  // Seed a campaign/project for ProjectMetricCard.
  const campaignRes = await page.request.post(`/api${base}/campaigns`, {
    headers: { origin, "Idempotency-Key": randomUUID() },
    data: { name: "Wave 4 Metric Campaign", type: "conference" },
  });
  expect(campaignRes.status()).toBe(201);
  const { id: campaignId } = (await campaignRes.json()) as { id: string };

  // Seed a published course with one lesson for LessonComplete.
  const slug = `w4-anim-${Date.now().toString(36)}`;
  const courseRes = await page.request.post(`/api${base}/catalog`, {
    headers: { origin },
    data: {
      kind: "course",
      slug,
      title: "Wave 4 Animation Course",
      summary: "Verification course for LessonComplete animation checks.",
      visibility: "unlisted",
      sections: [
        {
          title: "Week One",
          lessons: [{ title: "First lesson", body: bodyDoc("Lesson body for animation verification."), published: true }],
        },
      ],
    },
  });
  expect(courseRes.status()).toBe(200);
  const createdCourse = (await courseRes.json()) as { id: string; version: number };
  expect(
    (
      await page.request.put(`/api${base}/catalog/${createdCourse.id}/state`, {
        headers: { origin },
        data: { version: createdCourse.version, state: "published" },
      })
    ).status(),
  ).toBe(200);
  expect((await page.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const contentRes = await page.request.get(`/api/catalog/${slug}/content`);
  expect(contentRes.status()).toBe(200);
  const { lessons } = (await contentRes.json()) as { lessons: { id: string }[] };
  const lessonId = lessons[0]!.id;

  await page.setViewportSize({ width: 1280, height: 900 });

  for (const reducedMotion of reducedMotionModes) {
    await page.emulateMedia({ reducedMotion });

    // 1. KanbanBoard (/campaigns/[campaignId]/boards)
    const boardsResponse = await page.goto(`${base}/campaigns/${campaignId}/boards`);
    expect(boardsResponse, `KanbanBoard (${reducedMotion}) missing response`).not.toBeNull();
    expect(boardsResponse!.status(), `KanbanBoard (${reducedMotion}) HTTP status`).toBeLessThan(400);
    await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
    await page.locator("[data-tasks-layout]").getByRole("radio", { name: "Board view" }).click();
    const boardColumns = page.locator("[data-board-column]");
    await expect(boardColumns.first()).toBeVisible();
    expect(await boardColumns.count(), `KanbanBoard (${reducedMotion}) column count`).toBeGreaterThanOrEqual(3);
    const beforeBox = await boardColumns.first().boundingBox();
    await page.waitForTimeout(150);
    const afterBox = await boardColumns.first().boundingBox();
    expect(beforeBox?.width, `KanbanBoard (${reducedMotion}) width stability`).toBe(afterBox?.width);
    expect(beforeBox?.height, `KanbanBoard (${reducedMotion}) height stability`).toBe(afterBox?.height);
    const boardOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(boardOverflow, `KanbanBoard (${reducedMotion}) horizontal overflow`).toBeLessThanOrEqual(0);

    // 2. ProjectMetricCard (/campaigns/[id])
    await page.goto(`${base}/campaigns/${campaignId}`);
    await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
    const metricCard = page.locator("[data-metric]").first();
    await expect(metricCard).toBeVisible();
    const metricHasTabular = await metricCard.evaluate((el) => Boolean(el.querySelector(".tabular-nums")));
    expect(metricHasTabular, `ProjectMetricCard (${reducedMotion}) tabular-nums`).toBe(true);
    const metricBoxBefore = await metricCard.boundingBox();
    await page.waitForTimeout(250);
    const metricBoxAfter = await metricCard.boundingBox();
    expect(metricBoxBefore?.width, `ProjectMetricCard (${reducedMotion}) width stability`).toBe(metricBoxAfter?.width);
    expect(metricBoxBefore?.height, `ProjectMetricCard (${reducedMotion}) height stability`).toBe(metricBoxAfter?.height);
    const meterCard = page.locator('[data-metric]:has([role="meter"])').first();
    await expect(meterCard).toBeVisible();
    const durations = await meterCard.evaluate((el) =>
      [...el.querySelectorAll('[role="meter"] span')].map((span) => getComputedStyle(span).transitionDuration),
    );
    expect(durations.length, `ProjectMetricCard (${reducedMotion}) meter tick count`).toBeGreaterThan(0);
    for (const duration of durations) {
      if (reducedMotion === "reduce") expect(duration).toBe("0s");
      else expect(duration).not.toBe("0s");
    }

    // 3. ReportStatCards (/crm/reports)
    await page.goto(`${base}/crm/reports`);
    await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
    const reportStats = page.locator('[data-testid="report-stats"]');
    await expect(reportStats).toBeVisible();
    const reportValues = reportStats.locator('[data-testid="report-value"]');
    const reportValueCount = await reportValues.count();
    for (let index = 0; index < reportValueCount; index++) {
      const el = reportValues.nth(index);
      const className = (await el.getAttribute("class")) ?? "";
      // Numeric values carry tabular-nums; words-only values ("Not counted") intentionally do not.
      const text = (await el.textContent())?.trim() ?? "";
      if (/^[\d.,%$\s-]+$/.test(text)) {
        expect(className, `ReportStatCards (${reducedMotion}) tabular-nums for "${text}"`).toContain("tabular-nums");
      }
    }
    const reportBoxBefore = await reportStats.boundingBox();
    await page.waitForTimeout(250);
    const reportBoxAfter = await reportStats.boundingBox();
    expect(reportBoxBefore?.height, `ReportStatCards (${reducedMotion}) height stability`).toBe(reportBoxAfter?.height);
    const fillDurations = await reportStats.evaluate((el) =>
      [...el.querySelectorAll('[role="progressbar"] span span')].map((span) => getComputedStyle(span).transitionDuration),
    );
    expect(fillDurations.length, `ReportStatCards (${reducedMotion}) progress fill count`).toBeGreaterThan(0);
    for (const duration of fillDurations) {
      if (reducedMotion === "reduce") expect(duration).toBe("0s");
      else expect(duration).not.toBe("0s");
    }

    // 4. LessonComplete (/courses/[slug]/learn)
    await page.goto(`/courses/${slug}/learn?lesson=${lessonId}`);
    const completeButton = page.locator("[data-lesson-complete]:visible").first();
    await expect(completeButton).toBeVisible();
    const initialPressed = await completeButton.getAttribute("aria-pressed");
    const buttonBoxBefore = await completeButton.boundingBox();
    await completeButton.click();
    const expectedPressed = initialPressed === "true" ? "false" : "true";
    await expect(completeButton).toHaveAttribute("aria-pressed", expectedPressed);
    const buttonBoxAfter = await completeButton.boundingBox();
    expect(buttonBoxAfter?.width, `LessonComplete (${reducedMotion}) width stability`).toBe(buttonBoxBefore?.width);
    expect(buttonBoxAfter?.height, `LessonComplete (${reducedMotion}) height stability`).toBe(buttonBoxBefore?.height);
    const btnDuration = await completeButton.evaluate((el) => getComputedStyle(el).transitionDuration);
    if (reducedMotion === "reduce") expect(btnDuration).toBe("0s");
    else expect(btnDuration).not.toBe("0s");
  }

  errors.assertNone("Wave 4 animation targets");
});

test("Wave 4 offline to online reconnection recovery", async ({ page, context }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/sign-in");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await signIn(page);
  const tenantId = await createWorkspace(page, "Wave 4 Offline Recovery");
  const peopleUrl = `/workspaces/${tenantId}/crm/people`;

  await page.goto(peopleUrl);
  await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
  await expect(page.locator("[data-shell-header]")).toBeVisible();

  await context.setOffline(true);
  await page.goto(peopleUrl);
  await saysWhichPage(page, () => expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible());

  await context.setOffline(false);
  // The screen goes on to the page by itself; only then is it opened again.
  await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
  await page.waitForLoadState("load");
  await page.goto(peopleUrl);
  await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
  await expect(page.locator("[data-shell-header]")).toBeVisible();
  expect(pageErrors, "unexpected pageerror during offline/online recovery").toEqual([]);
});
