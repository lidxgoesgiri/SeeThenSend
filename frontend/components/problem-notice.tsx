import type { ReactNode } from "react";
import type { ApiError } from "@/lib/api/client";
import { problemText } from "@/lib/copy/problems";

type ProblemProps = {
  error: Pick<ApiError, "type" | "problem">;
  side: "store" | "shopper";
  /** What to do about it, when there is something. */
  children?: ReactNode;
};

/** Something went wrong next to things that still work. */
export function ProblemNotice({ error, side, doing, children }: ProblemProps & { doing: "reading" | "sending" }) {
  return (
    <div role="alert" className="grid justify-items-start gap-1 border-l-4 border-danger bg-paper px-3.5 py-2.5 text-small">
      <p>{problemText(error, { side, doing })}</p>
      {error.type === "/problems/internal" && error.problem?.request_id && (
        <p className="text-caption">Reference {error.problem.request_id}</p>
      )}
      {children}
    </div>
  );
}

/** There is nothing else to show. The first sentence says what happened, the rest what to do. */
export function ProblemPage({ error, side, children }: ProblemProps) {
  const [what, next] = problemText(error, { side, doing: "reading" }).split(/(?<=\.) (.+)/);
  return (
    <div className="grid justify-items-start gap-3 px-4 py-12">
      <h1 className="text-screen">{what}</h1>
      {next && <p>{next}</p>}
      {children}
    </div>
  );
}
