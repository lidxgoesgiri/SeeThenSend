import { ProblemPage } from "@/components/problem-notice";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api/client";
import { StartStore } from "./start-store";

type StoreProblemProps = { error: ApiError; reload: () => Promise<unknown> };

/** Nothing of the store can be shown. One that has expired gives way to a new one. */
export const StoreProblem = ({ error, reload }: StoreProblemProps) => (
  <div className="mx-auto max-w-400 lg:px-2">
    <ProblemPage error={error} side="store">
      {error.type === "/problems/unauthorized" ? (
        <StartStore>Start a new one</StartStore>
      ) : (
        <Button onClick={() => void reload()}>Try again</Button>
      )}
    </ProblemPage>
  </div>
);
