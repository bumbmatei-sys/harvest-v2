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

// The server streams parts of a page into hidden pieces (<div hidden id="S:0">), and React moves each into place shortly after it arrived, which can be
// after the load event. Until then the screen can be blank or hold a hidden second copy of a text, which no person sees but a locator finds. So a plain
// goto, reload or waitForURL (a page reached by a redirect or a move inside the app) also waits until the pieces are in place. A piece that never moves is not hidden from a spec: the wait ends and the spec judges the page.
const settled = (page: Page) => page.waitForFunction(() => !document.querySelector('[hidden][id^="S:"]'), undefined, { timeout: 5_000 }).then(() => undefined, () => undefined);
const waitForPieces = (page: Page) => {
  const goto = page.goto.bind(page), reload = page.reload.bind(page), waitForURL = page.waitForURL.bind(page);
  page.goto = async (url, options) => { const response = await goto(url, options); if (!options?.waitUntil) await settled(page); return response; };
  page.reload = async (options) => { const response = await reload(options); if (!options?.waitUntil) await settled(page); return response; };
  page.waitForURL = async (url, options) => { await waitForURL(url, options); if (!options?.waitUntil) await settled(page); };
};
// The test's own page is announced twice (by the patched browser and by the context fixture): wrap it once, or the wait doubles.
const prepared = new WeakSet<Page>();
const prepare = (page: Page) => { if (prepared.has(page)) return; prepared.add(page); keepCaret(page); waitForPieces(page); };
const watchPages = (context: BrowserContext) => { context.pages().forEach(prepare); context.on("page", prepare); };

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
      prepare(page);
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
