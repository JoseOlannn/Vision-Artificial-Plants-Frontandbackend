import path from "node:path";
import sharp from "sharp";

export class ImageValidationError extends Error {}

export interface ValidatedImage {
  name: string;
  buffer: Buffer;
}

const SUPPORTED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_PIXELS = 32_000_000;

export async function validateImage(
  buffer: Buffer,
  originalName: string,
  options: { maxUploadMb?: number; minSide?: number } = {},
): Promise<ValidatedImage> {
  const maxUploadMb = options.maxUploadMb ?? 10;
  const minSide = options.minSide ?? 64;

  if (buffer.length > maxUploadMb * 1024 * 1024) {
    throw new ImageValidationError(`La imagen supera el límite de ${maxUploadMb} MB.`);
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new ImageValidationError("No se pudo leer la imagen; verifica que el archivo sea válido.");
  }

  if (!metadata.format || !SUPPORTED_FORMATS.has(metadata.format)) {
    throw new ImageValidationError("Formato no compatible. Usa JPEG, PNG o WEBP.");
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (width <= 0 || height <= 0) {
    throw new ImageValidationError("No se pudo leer la imagen; verifica que el archivo sea válido.");
  }
  if (width * height > MAX_PIXELS) {
    throw new ImageValidationError("La imagen supera el límite de 32 megapíxeles.");
  }

  let orientedBuffer: Buffer;
  try {
    orientedBuffer = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .toColorspace("srgb")
      .jpeg({ quality: 92, mozjpeg: false })
      .toBuffer();
  } catch {
    throw new ImageValidationError("No se pudo leer la imagen; verifica que el archivo sea válido.");
  }

  const orientedMeta = await sharp(orientedBuffer).metadata();
  const finalWidth = orientedMeta.width ?? 0;
  const finalHeight = orientedMeta.height ?? 0;
  if (Math.min(finalWidth, finalHeight) < minSide) {
    throw new ImageValidationError(
      `La imagen debe medir al menos ${minSide} píxeles por lado.`,
    );
  }

  const baseName = path.basename(originalName || "imagen").replace(/\.[^.]+$/, "") || "imagen";
  return {
    name: `${baseName}.jpg`,
    buffer: orientedBuffer,
  };
}
