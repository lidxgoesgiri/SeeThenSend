import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { expect, test } from "vitest";
import config from "@/next.config";

// Not to be seen on a local server: there the headers of the API win.
test.each([
  ["/", true],
  ["/store/orders/1005", true],
  ["/hero/kurta-maroon-worn.jpg", true],
  ["/api/v1/catalog", false],
  ["/api/v1/catalog/images/kurta-maroon.jpg", false],
])("%s gets the headers of the site: %s", async (path, expected) => {
  const rules = (await config.headers?.()) ?? [];
  expect(rules.some(({ source }) => getPathMatch(source)(path))).toBe(expected);
});
