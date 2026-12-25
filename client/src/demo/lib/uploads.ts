import { HttpError } from "./errors";

/** Shrinks a photo so it fits in the browser's storage. Anything that is not a real photo fails to open. */
export async function savePhoto(file: File): Promise<string> {
  const refuse = new HttpError(422, `"${file.name.slice(0, 60)}" is not a photo we can use. Upload a JPG, PNG or WebP.`);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw refuse;
  if (file.size > 12 * 1024 * 1024) throw new HttpError(400, "Each photo must be 12 MB or smaller.");
  const image = await createImageBitmap(file).catch(() => { throw refuse; });
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}
