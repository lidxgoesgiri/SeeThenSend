type HomePicture = { name: string; data: Buffer };

/** A picture on the home page has to be a recorded try-on, or the photo it was made from. */
function pictureProblem({ name, data }: HomePicture): string | null {
  if (data.includes("PLACEHOLDER")) return `${name} is a drawn stand-in.`;
  // The label the try-on service writes into its own pictures, "compositeWithTrainedAlgorithmicMedia" among others.
  if (name.includes("-worn") && !data.includes("rainedAlgorithmicMedia")) {
    return `${name} does not say that it was made by AI.`;
  }
  return data.length > 150_000 ? `${name} is larger than 150 kB.` : null;
}

/** Why this build may not go to production. Empty when it may. */
export function releaseProblems(env: Record<string, string | undefined>, pictures: HomePicture[]): string[] {
  const problems: string[] = [];
  if (env.NEXT_PUBLIC_API_MODE === "fixtures") problems.push("NEXT_PUBLIC_API_MODE=fixtures shows sample data only.");
  if (!env.BACKEND_URL) problems.push("BACKEND_URL is missing.");
  if ((env.PROXY_SECRET ?? "").length < 32) problems.push("PROXY_SECRET needs at least 32 characters.");
  return [...problems, ...pictures.flatMap((picture) => pictureProblem(picture) ?? [])];
}
