import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { releaseProblems } from "@/lib/release";

const good = { BACKEND_URL: "https://api.example.test", PROXY_SECRET: "s".repeat(32), NEXT_PUBLIC_API_MODE: "live" };

test("a complete live build may go out", () => {
  expect(releaseProblems(good, [])).toEqual([]);
});

test.each([
  ["example data", { NEXT_PUBLIC_API_MODE: "fixtures" }],
  ["no backend", { BACKEND_URL: "" }],
  ["a short secret", { PROXY_SECRET: "short" }],
])("a build with %s may not", (_, change) => {
  expect(releaseProblems({ ...good, ...change }, [])).toHaveLength(1);
});

const MADE_BY_AI = "trainedAlgorithmicMedia";
const picture = (name: string, text: string, size = 0) => ({ name, data: Buffer.concat([Buffer.from(text), Buffer.alloc(size)]) });

test("the pictures of the home page must be the real ones and still say that AI made them", () => {
  const problems = (...pictures: ReturnType<typeof picture>[]) => releaseProblems(good, pictures);
  expect(problems(picture("tee-rust-worn.jpg", "compositeWithTrainedAlgorithmicMedia"), picture("tee-rust.jpg", MADE_BY_AI))).toEqual([]);
  expect(problems(picture("tee-rust.jpg", "PLACEHOLDER"))).toEqual(["tee-rust.jpg is a drawn stand-in."]);
  expect(problems(picture("tee-rust.jpg", ""))).toEqual(["tee-rust.jpg does not say that it was made by AI."]);
  expect(problems(picture("tee-rust.jpg", MADE_BY_AI, 150_001))).toEqual(["tee-rust.jpg is larger than 150 kB."]);
  expect(problems(picture("kurta-maroon-worn.jpg", MADE_BY_AI, 75_000))).toEqual(["kurta-maroon-worn.jpg is larger than 75 kB."]);
});

test("the pictures in the repository may go out", () => {
  const pictures = readdirSync("public/hero").map((name) => ({ name, data: readFileSync(`public/hero/${name}`) }));
  expect(pictures).toHaveLength(9);
  expect(releaseProblems(good, pictures)).toEqual([]);
});
