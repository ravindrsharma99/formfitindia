/** Natural pixel dimensions of an image file. */
export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Read an image blob's natural dimensions by decoding it through an object URL.
 * The temporary URL is always revoked before the promise settles.
 */
export function readImageDimensions(file: Blob): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image dimensions."));
    };
    img.src = url;
  });
}
