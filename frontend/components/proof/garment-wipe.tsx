"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Schema } from "@/lib/api/client";
import { motionIsOn, play } from "@/lib/motion/play";
import { isSamePicture } from "@/lib/picture";
import { cn, pause } from "@/lib/utils";
import { Picture } from "./picture";

type Shown = Pick<Schema<"Picture">, "kind" | "image">;
type Layer = {
  id: number;
  picture: Shown;
  /** `broken`: it could not be loaded. `renewed`: it was tried again, and will not be tried a third time. */
  address: "fine" | "broken" | "renewed";
};

const slanted = (left: number) => `polygon(${left}% 0, 116% 0, 116% 100%, ${left - 16}% 100%)`;
const sweep = (ahead: number) => [{ clipPath: slanted(116 - ahead) }, { clipPath: slanted(-ahead) }];

type GarmentWipeProps = {
  picture: Shown;
  /** For an address that can run out. Afterwards `picture` is the same one with an address that works. */
  onStale?: () => Promise<unknown>;
};

/** Another picture of the garment sweeps over the one that is there. Quick changes simply lie on top of each other. */
export function GarmentWipe({ picture, onStale }: GarmentWipeProps) {
  const [layers, setLayers] = useState<Layer[]>([{ id: 0, picture, address: "fine" }]);
  const top = layers.at(-1);

  if (top && !isSamePicture(top.picture.image, picture.image)) {
    setLayers([...layers, { id: top.id + 1, picture, address: "fine" }]);
  } else if (top?.address === "broken") {
    setLayers([...layers.slice(0, -1), { ...top, picture, address: "renewed" }]);
  }

  async function renew({ id, address }: Layer) {
    if (address !== "fine") return;
    await onStale?.();
    setLayers((all) => all.map((layer) => (layer.id === id ? { ...layer, address: "broken" } : layer)));
  }

  return layers.map((layer, index) => (
    <Sheet
      key={layer.id}
      picture={layer.picture}
      isSecondTry={layer.address === "renewed"}
      isOnTop={index > 0}
      onCovered={() => setLayers((all) => all.filter(({ id }) => id >= layer.id))}
      onError={() => void renew(layer)}
    />
  ));
}

type SheetProps = {
  picture: Shown;
  isSecondTry: boolean;
  isOnTop: boolean;
  onCovered: () => void;
  onError: () => void;
};

function Sheet({ picture: { kind, image }, isSecondTry, isOnTop, onCovered, onError }: SheetProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const [isReady, setReady] = useState(!isOnTop);
  const covered = useEffectEvent(onCovered);

  // Empty, it would wipe away the picture that is there. One that takes long comes all the same.
  useEffect(() => {
    if (isReady) return;
    let isHere = true;
    const loaded = sheet.current?.querySelector("img")?.decode().catch(() => undefined);
    void Promise.race([loaded, pause(400)]).then(() => {
      if (!isHere) return;
      setReady(true);
      // Without a sweep the picture under it is gone at once.
      if (!motionIsOn()) covered();
    });
    return () => {
      isHere = false;
    };
  }, [isReady]);

  // Only when it is laid down. That it later becomes the lowest one is no reason to move again.
  useLayoutEffect(() => {
    if (!isReady || !line.current) return;
    void play(line.current, sweep(2), { duration: 420, curve: "fold" });
    void play(sheet.current, sweep(0), { duration: 420, curve: "fold" }).then((last) => last && covered());
  }, [isReady]);
  const hidden = !isReady && "invisible";

  return (
    <>
      {isOnTop && <span ref={line} data-slot="wipe-line" className={cn("absolute inset-0 bg-paper", hidden)} />}
      <div ref={sheet} data-slot="wipe" className={cn("absolute inset-0 bg-photo", hidden)}>
        {/* A new element loads again, even from the same address. */}
        <Picture key={String(isSecondTry)} image={image} kind={kind} onError={onError} />
      </div>
    </>
  );
}
