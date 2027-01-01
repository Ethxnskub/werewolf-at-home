const SIZE = 192;

/** Phones can keep photos in a format that most browsers cannot open. */
export class UnreadablePicture extends Error {}

/** Cuts the middle out of a picture and shrinks it to a small JPEG. */
function cutSquare(source: CanvasImageSource, width: number, height: number, mirrored = false): string {
  const side = Math.min(width, height);
  if (side === 0) throw new UnreadablePicture('empty picture');
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency, and see-through parts would turn black.
  context.fillStyle = '#e8d9b8';
  context.fillRect(0, 0, SIZE, SIZE);
  context.imageSmoothingQuality = 'high';
  if (mirrored) {
    context.translate(SIZE, 0);
    context.scale(-1, 1);
  }
  // Faces usually sit above the middle of a tall photo.
  const top = (height - side) * 0.35;
  context.drawImage(source, (width - side) / 2, top, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new UnreadablePicture('not a picture this browser can open'));
    image.src = url;
  });
}

/** Makes a small picture from a file. Drawing it anew also drops what else it carries, such as where it was taken. */
export async function shrinkPicture(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    return cutSquare(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Keeps what the camera shows right now, the way round its owner sees it. */
export function photoFromVideo(video: HTMLVideoElement): string {
  return cutSquare(video, video.videoWidth, video.videoHeight, true);
}
