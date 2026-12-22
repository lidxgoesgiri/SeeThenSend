"use client";

import type { ReactNode } from "react";
import { SWRConfig, type SWRConfiguration } from "swr";
import { retryDelay } from "@/lib/api/retry";

const config: SWRConfiguration = {
  onErrorRetry(error, _key, _config, revalidate, { retryCount }) {
    const wait = retryDelay(error, retryCount);
    if (wait !== null) setTimeout(() => void revalidate({ retryCount }), wait);
  },
};

type ApiRootProps = { children: ReactNode };

/** How every page reads from the backend. */
export const ApiRoot = ({ children }: ApiRootProps) => <SWRConfig value={config}>{children}</SWRConfig>;
