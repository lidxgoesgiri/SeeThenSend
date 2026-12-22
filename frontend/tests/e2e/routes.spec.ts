import { expect, test } from "./app";

const icons = "link[rel=icon], link[rel=apple-touch-icon]";

test("the tab, an old browser and a phone's home screen all find an icon", async ({ page, request }) => {
  await page.goto("/");
  const found = await page.locator(icons).evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(found.map((href) => href.split("?")[0]).sort()).toEqual([
    expect.stringMatching(/^\/apple-icon/),
    "/favicon.ico",
    expect.stringMatching(/^\/icon/),
  ]);
  for (const href of found) {
    const answer = await request.get(href);
    expect(answer.ok(), href).toBe(true);
    expect(answer.headers()["content-type"], href).toMatch(/^image\//);
  }
});
