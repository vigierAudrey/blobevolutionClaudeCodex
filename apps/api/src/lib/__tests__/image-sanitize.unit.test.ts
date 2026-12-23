/**
 * Normalisation des photos (sans stockage ni base de données).
 * Images générées à la volée : 40×20 px, orientation EXIF 6 (= 90° horaire).
 */
import sharp from 'sharp';
import { sanitizeImageBuffer, ImageSanitizeError } from '../image-sanitize';

const MARKER = 'BlobTestDevice';

async function photoWithMetadata(format: 'jpeg' | 'png' | 'webp'): Promise<Buffer> {
  const base = sharp({
    create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 60, b: 30 } },
  })
    .withExif({
      IFD0: { Make: MARKER, Model: MARKER, Copyright: MARKER },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '45/1 0/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '1/1 12/1 0/1' },
    })
    .withMetadata({ orientation: 6 });
  return base.toFormat(format).toBuffer();
}

describe('sanitizeImageBuffer', () => {
  it('jpeg de départ : contient bien les métadonnées de test', async () => {
    const input = await photoWithMetadata('jpeg');
    const meta = await sharp(input).metadata();
    expect(meta.orientation).toBe(6);
    expect(meta.exif).toBeDefined();
    expect(input.includes(Buffer.from(MARKER))).toBe(true);
  });

  for (const [format, mime] of [
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['webp', 'image/webp'],
  ] as const) {
    it(`${format} : métadonnées retirées, orientation appliquée, format conservé`, async () => {
      const input = await photoWithMetadata(format);
      const output = await sanitizeImageBuffer(input, mime);
      const meta = await sharp(output).metadata();

      expect(meta.format).toBe(format);
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      // 40×20 tourné de 90° → 20×40 : la photo s'affiche dans le bon sens sans EXIF
      expect(meta.width).toBe(20);
      expect(meta.height).toBe(40);
      expect(output.includes(Buffer.from(MARKER))).toBe(false);
      expect(output.includes(Buffer.from('Exif\0\0'))).toBe(false);
    });
  }

  it('refuse un contenu qui n’est pas une image décodable', async () => {
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x41)]);
    await expect(sanitizeImageBuffer(fake, 'image/jpeg')).rejects.toBeInstanceOf(ImageSanitizeError);
  });

  it('refuse une image au-delà de la limite de pixels', async () => {
    const huge = await sharp({
      create: { width: 8000, height: 6000, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await expect(sanitizeImageBuffer(huge, 'image/png')).rejects.toBeInstanceOf(ImageSanitizeError);
  });
});
