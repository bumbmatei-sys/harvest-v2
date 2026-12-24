import { expect, type Page } from "./test";

/** Opens the reader view (the rendered email) from the editor's menu, checks it and closes it again. */
export async function asReader(page: Page, check: () => Promise<void>) {
  // A drawer covers the page until it has finished closing; a person can reach the menu only then.
  await expect(page.locator("[data-editor-drawer]")).toHaveCount(0);
  const more = page.getByRole("button", { name: "More options", exact: true }), seeIt = page.getByRole("menuitem", { name: "See it as Ana" });
  await more.click();
  await expect(seeIt).toBeVisible();
  // The menu stands by its button, on the screen. When it does not, say where both are and what is scrolled.
  await expect(seeIt).toBeInViewport({ timeout: 5_000 }).catch(async (error: Error) => {
    const where = await page.evaluate(() => ({ height: innerHeight, scrolled: [...document.querySelectorAll("*")].filter((el) => el.scrollTop > 0).map((el) => `${el.tagName}#${el.id} ${el.scrollTop}`),
      button: document.querySelector('[data-newsletter-editor] [aria-haspopup="menu"][data-state="open"]')?.getBoundingClientRect().top, menu: document.querySelector('[role="menu"]')?.getBoundingClientRect().top, focus: document.activeElement?.outerHTML.slice(0, 120) }));
    throw new Error(`The menu opened off the screen: ${JSON.stringify(where)}\n${error.message}`);
  });
  await seeIt.click();
  await check();
  await page.keyboard.press("Escape");
}
