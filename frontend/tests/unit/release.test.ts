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

const picture = (name: string, text: string, size = 0) => ({ name, data: Buffer.concat([Buffer.from(text), Buffer.alloc(size)]) });

test("the pictures of the home page must be recorded try-ons that still say what they are", () => {
  const problems = (...pictures: ReturnType<typeof picture>[]) => releaseProblems(good, pictures);
  expect(problems(picture("tee-rust-worn.jpg", "compositeWithTrainedAlgorithmicMedia"), picture("tee-rust.jpg", ""))).toEqual([]);
  expect(problems(picture("tee-rust.jpg", "PLACEHOLDER"))).toEqual(["tee-rust.jpg is a drawn stand-in."]);
  expect(problems(picture("tee-rust-worn.jpg", ""))).toEqual(["tee-rust-worn.jpg does not say that it was made by AI."]);
  expect(problems(picture("tee-rust.jpg", "", 150_001))).toEqual(["tee-rust.jpg is larger than 150 kB."]);
  expect(problems(picture("pullover-plum-worn.jpg", "compositeWithTrainedAlgorithmicMedia", 75_000))).toEqual([
    "pullover-plum-worn.jpg is larger than 75 kB.",
  ]);
});

test("the pictures in the repository only wait for the real ones", () => {
  const pictures = readdirSync("public/hero").map((name) => ({ name, data: readFileSync(`public/hero/${name}`) }));
  expect(pictures).toHaveLength(9);
  expect(releaseProblems(good, pictures).filter((problem) => !problem.endsWith("is a drawn stand-in."))).toEqual([]);
});
