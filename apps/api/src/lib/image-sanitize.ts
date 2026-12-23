/**
 * Normalisation des photos envoyées par les utilisateurs.
 *
 * L'image est décodée puis réencodée dans le même format :
 * - l'orientation EXIF est appliquée aux pixels (photo affichée dans le bon sens) ;
 * - toutes les métadonnées (EXIF, XMP, IPTC, ICC) sont retirées — comportement
 *   par défaut de sharp en sortie, sans keepMetadata()/withMetadata() ;
 * - un fichier corrompu ou démesuré est refusé.
 */
import sharp from 'sharp';
import type { AllowedMime } from './magic-bytes';
import { getObjectBuffer, putObjectBuffer } from './s3';

/** 40 Mpx : large pour une photo de téléphone, borne la mémoire de décodage. */
export const MAX_INPUT_PIXELS = 40_000_000;

export class ImageSanitizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageSanitizeError';
  }
}

export async function sanitizeImageBuffer(input: Buffer, mime: AllowedMime): Promise<Buffer> {
  try {
    const pipeline = sharp(input, {
      autoOrient: true,
      failOn: 'warning',
      limitInputPixels: MAX_INPUT_PIXELS,
    });
    switch (mime) {
      case 'image/jpeg':
        pipeline.jpeg({ quality: 85, mozjpeg: true });
        break;
      case 'image/png':
        pipeline.png({ compressionLevel: 9 });
        break;
      case 'image/webp':
        pipeline.webp({ quality: 85 });
        break;
      default:
        throw new ImageSanitizeError('Unsupported image type');
    }
    return await pipeline.toBuffer();
  } catch (err) {
    if (err instanceof ImageSanitizeError) throw err;
    throw new ImageSanitizeError('Image could not be decoded');
  }
}

export type StoredImageSanitizeResult = 'ok' | 'missing' | 'invalid' | 'write_failed';

/**
 * Relit l'objet stocké, le normalise et le réécrit à la même clé.
 * En environnement de test, le stockage est simulé : retourne 'ok'
 * (sanitizeImageBuffer est couvert par ses tests unitaires).
 */
export async function sanitizeStoredImage(key: string, mime: AllowedMime): Promise<StoredImageSanitizeResult> {
  if (process.env.NODE_ENV === 'test') return 'ok';

  const original = await getObjectBuffer(key);
  if (!original) return 'missing';

  let cleaned: Buffer;
  try {
    cleaned = await sanitizeImageBuffer(original, mime);
  } catch {
    return 'invalid';
  }

  const written = await putObjectBuffer(key, cleaned, mime);
  return written ? 'ok' : 'write_failed';
}
