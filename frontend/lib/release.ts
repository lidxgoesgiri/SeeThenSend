/** Why this build may not go to production. Empty when it may. */
export function releaseProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  if (env.NEXT_PUBLIC_API_MODE === "fixtures") problems.push("NEXT_PUBLIC_API_MODE=fixtures shows sample data only.");
  if (!env.BACKEND_URL) problems.push("BACKEND_URL is missing.");
  if ((env.PROXY_SECRET ?? "").length < 32) problems.push("PROXY_SECRET needs at least 32 characters.");
  return problems;
}
