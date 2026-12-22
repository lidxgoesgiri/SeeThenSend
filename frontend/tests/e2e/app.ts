import { randomInt } from "node:crypto";
import { test as base } from "@playwright/test";

/** Every test comes from an address of its own, so the limits per visitor never touch another test. */
export const someAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": someAddress() }),
});

export { expect } from "@playwright/test";
