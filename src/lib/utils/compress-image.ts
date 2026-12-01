/**
 * Compresses an image File using an off-screen canvas element.
 * Results are cached per File reference + target dimensions so background
 * pre-compression on file selection finishes before form submission.
 */
const compressedCache = new WeakMap<File, Map<string, Promise<Blob>>>();

export function compressImage(
  file: File,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.7,
  outputType = 'image/jpeg'
): Promise<Blob> {
  const key = `${maxWidth}x${maxHeight}:${quality}:${outputType}`;
  let perFile = compressedCache.get(file);
  if (!perFile) {
    perFile = new Map();
    compressedCache.set(file, perFile);
  }
  const existing = perFile.get(key);
  if (existing) return existing;

  const promise = new Promise<Blob>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      if (height > maxHeight) {
        width = Math.round((width * maxHeight) / height);
        height = maxHeight;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get 2D canvas context'));
        return;
      }

      // White background for transparent PNGs converted to JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Canvas toBlob failed'));
            return;
          }
          resolve(blob);
        },
        outputType,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      perFile?.delete(key);
      reject(new Error('Failed to load image for compression'));
    };
    img.src = objectUrl;
  });

  perFile.set(key, promise);
  return promise;
}

export function compressAadhar(file: File): Promise<Blob> {
  return compressImage(file, 1000, 1000, 0.65, 'image/jpeg');
}

export function compressSelfie(file: File): Promise<Blob> {
  return compressImage(file, 600, 600, 0.65, 'image/jpeg');
}

export function compressPaymentProof(file: File): Promise<Blob> {
  return compressImage(file, 1100, 1100, 0.72, 'image/jpeg');
}

export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}
