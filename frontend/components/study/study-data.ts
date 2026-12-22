import { useSyncExternalStore } from "react";
import useSWRImmutable from "swr/immutable";
import { api, ApiError, type Schema } from "@/lib/api/client";
import { focusMain } from "@/lib/focus";
import { tokenStore } from "@/lib/session";

type StudySession = Schema<"StudySession">;

/** Where this device keeps its place in the study. */
const placeKey = tokenStore("study");

/** The text that was agreed to has changed since, and the study began anew. */
const isOver = (cause: unknown) => cause instanceof ApiError && cause.type === "/problems/not-found";

function load(url: string): Promise<void> {
  const image = new Image();
  image.src = url;
  return image.decode();
}

/** A picture that comes late, or not at all, would change some of the orders only. So all come before the first. */
async function withPictures(session: StudySession): Promise<StudySession> {
  try {
    await Promise.all(session.trials.map(({ picture }) => picture && load(picture.url)));
  } catch {
    throw new ApiError("offline");
  }
  return session;
}

/** The study, and how far somebody has come in it on this device. */
export function useStudy() {
  const token = useSyncExternalStore(placeKey.subscribe, placeKey.get, () => "");
  const study = useSWRImmutable<Schema<"StudyResults">, ApiError>("study", api.studyResults);
  const place = useSWRImmutable<StudySession | undefined, ApiError>(
    token ? "study-place" : null,
    async () => {
      try {
        return await withPictures(await api.studySession(token ?? ""));
      } catch (cause) {
        if (!isOver(cause)) throw cause;
        placeKey.clear();
        return undefined;
      }
    },
    // Somebody whose place is over may take another one at once. That is not the same question asked twice.
    { dedupingInterval: 0 },
  );
  const missing = study.data ? place : study;

  return {
    study: study.data,
    /** Not known before the browser has looked. */
    hasPlace: token === "" ? undefined : token !== null,
    session: place.data,
    error: missing.data ? undefined : missing.error,
    reload: async () => void (await missing.mutate()),
    rereadText: async () => void (await study.mutate()),
    async start(consentVersion: string) {
      const { session_token } = await api.startStudy({ adult: true, consent_version: consentVersion });
      placeKey.set(session_token);
      focusMain();
    },
    async answer(given: Schema<"StudyAnswer">) {
      if (!token || !place.data) return;
      const { data } = place;
      try {
        await api.answerStudy(token, given);
        await place.mutate({ ...data, answered: [...data.answered, given.trial] }, { revalidate: false });
      } catch (cause) {
        if (!isOver(cause)) throw cause;
        await place.mutate(undefined, { revalidate: false });
        placeKey.clear();
      }
    },
  };
}
