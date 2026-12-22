import type { Page } from "@playwright/test";

/** What a phone held upright writes in front of its photo: turn it by a quarter, and where it was taken. */
function exif(): Buffer {
  const tiff = Buffer.alloc(100);
  tiff.write("II*\0", 0, "latin1");
  tiff.writeUInt32LE(8, 4);
  const directory = (at: number, entries: [tag: number, type: number, count: number, value: number][]) => {
    tiff.writeUInt16LE(entries.length, at);
    entries.forEach(([tag, type, count, value], i) => {
      const entry = at + 2 + i * 12;
      tiff.writeUInt16LE(tag, entry);
      tiff.writeUInt16LE(type, entry + 2);
      tiff.writeUInt32LE(count, entry + 4);
      tiff.writeUInt32LE(value, entry + 8);
    });
  };
  const [SHORT, LONG, TEXT, RATIONAL] = [3, 4, 2, 5];
  directory(8, [
    [0x0112, SHORT, 1, 6], // Orientation
    [0x8825, LONG, 1, 38], // the GPS directory
  ]);
  directory(38, [
    [0x0001, TEXT, 2, "N".charCodeAt(0)],
    [0x0002, RATIONAL, 3, 68],
  ]);
  [18, 1, 31, 1, 12, 1].forEach((number, i) => tiff.writeUInt32LE(number, 68 + i * 4));
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/** A 12 MP photo of a person, stored lying on its side. Upright, its top is red. */
export async function takePhoto(page: Page) {
  const base64 = await page.evaluate(async () => {
    const upright = new OffscreenCanvas(3000, 4000);
    const paint = upright.getContext("2d");
    const lying = new OffscreenCanvas(4000, 3000);
    const turn = lying.getContext("2d");
    if (!paint || !turn) throw new Error("no canvas");
    const fill = (colour: string, x: number, y: number, width: number, height: number) => {
      paint.fillStyle = colour;
      paint.fillRect(x, y, width, height);
    };
    fill("#cfd4da", 0, 0, 3000, 4000);
    fill("#ff0000", 0, 0, 3000, 200);
    fill("#7a5238", 1250, 500, 500, 600); // head
    fill("#8a8f98", 900, 1100, 1200, 1500); // body
    fill("#3a3f47", 1000, 2600, 1000, 1400); // legs
    // The grain of a real sensor, which makes the file as heavy as a real one.
    const grain = new OffscreenCanvas(500, 500);
    const dots = grain.getContext("2d");
    const pixels = dots?.createImageData(500, 500);
    if (!dots || !pixels) throw new Error("no canvas");
    for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([i % 251, (i * 7) % 253, (i * 13) % 255, 24], i);
    dots.putImageData(pixels, 0, 0);
    paint.fillStyle = paint.createPattern(grain, "repeat") ?? "";
    paint.fillRect(0, 200, 3000, 3800);
    turn.translate(0, 3000);
    turn.rotate(-Math.PI / 2);
    turn.drawImage(upright, 0, 0);
    const bytes = new Uint8Array(await (await lying.convertToBlob({ type: "image/jpeg", quality: 0.97 })).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  });
  const jpeg = Buffer.from(base64, "base64");
  const buffer = Buffer.concat([jpeg.subarray(0, 2), exif(), jpeg.subarray(2)]);
  return { name: "IMG_2041.jpg", mimeType: "image/jpeg", buffer };
}

/** Call it before the page opens. Afterwards it tells what every upload of a photo carried. */
export async function recordUploads(page: Page) {
  await page.addInitScript(() => {
    const uploads: FormData[] = [];
    Object.assign(window, { uploads });
    const send = window.fetch;
    window.fetch = (input, init) => {
      if (init?.body instanceof FormData) uploads.push(init.body);
      return send(input, init);
    };
  });
  return () =>
    page.evaluate(async () => {
      const { uploads } = window as unknown as { uploads: FormData[] };
      return Promise.all(
        uploads.map(async (form) => {
          const { file, ...fields } = Object.fromEntries(form);
          if (!(file instanceof File)) throw new Error("an upload without a file");
          const bitmap = await createImageBitmap(file, { imageOrientation: "none" });
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
          canvas?.drawImage(bitmap, 0, 0);
          const [red = 0, green = 0] = canvas?.getImageData(bitmap.width / 2, 20, 1, 1).data ?? [];
          const text = new TextDecoder("latin1").decode(await file.arrayBuffer());
          return {
            fields,
            type: file.type,
            size: file.size,
            width: bitmap.width,
            height: bitmap.height,
            isUpright: red > 200 && green < 60,
            hasMetadata: text.includes("Exif"),
          };
        }),
      );
    });
}
