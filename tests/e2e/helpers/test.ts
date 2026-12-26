import { test as base, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

export * from "@playwright/test";

const configured = new WeakSet<APIRequestContext>();
function withRequestRetry(request: APIRequestContext) {
  if (!configured.has(request)) {
    configured.add(request);
    const fetch = request.fetch.bind(request);
    // Playwright's HTTP verbs delegate to fetch. Its transport retries only ECONNRESET.
    request.fetch = (url, options) => fetch(url, { ...options, maxRetries: 1 });
  }
  return request;
}

// Phase 8 speed: the browser receives only the message namespaces each part of the app uses (src/i18n/scoped-messages.tsx). A key the browser
// lacks is logged by next-intl as a MISSING_MESSAGE error and shown as its raw key, so every spec fails on one, in any page of any context.
const missingMessages: string[] = [];
const watchMessages = (context: BrowserContext) => context.on("console", (message) => {
  if (message.type() === "error" && message.text().includes("MISSING_MESSAGE")) missingMessages.push(`${message.page()?.url() ?? ""} ${message.text().slice(0, 200)}`);
});

// A screenshot hides the caret by default, by adding style="caret-color: transparent" to every field. On a page that has not hydrated yet, React then
// reports a hydration mismatch that no person ever sees. So page screenshots leave the caret alone unless a spec asks for it.
const keepCaret = (page: Page) => {
  const screenshot = page.screenshot.bind(page);
  page.screenshot = (options) => screenshot({ caret: "initial", ...options });
};
const watchPages = (context: BrowserContext) => { context.pages().forEach(keepCaret); context.on("page", keepCaret); };

export const test = base.extend<{ noMissingMessages: void }>({
  noMissingMessages: [async ({}, provide) => {
    missingMessages.length = 0;
    await provide();
    if (missingMessages.length) throw new Error(`Messages missing in the browser:\n${[...new Set(missingMessages)].join("\n")}`);
  }, { auto: true }],
  request: async ({ request }, provide) => provide(withRequestRetry(request)),
  context: async ({ context }, provide) => {
    withRequestRetry(context.request);
    watchMessages(context);
    watchPages(context);
    await provide(context);
  },
  // Cover specs that create additional signed-in browser contexts or pages.
  browser: [async ({ browser }, provide) => {
    const newContext = browser.newContext.bind(browser);
    const newPage = browser.newPage.bind(browser);
    browser.newContext = async (options) => {
      const context = await newContext(options);
      withRequestRetry(context.request);
      watchMessages(context);
      watchPages(context);
      return context;
    };
    browser.newPage = async (options) => {
      const page = await newPage(options);
      withRequestRetry(page.request);
      watchMessages(page.context());
      keepCaret(page);
      return page;
    };
    try {
      await provide(browser);
    } finally {
      browser.newContext = newContext;
      browser.newPage = newPage;
    }
  }, { scope: "worker" }],
});
