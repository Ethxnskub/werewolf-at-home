const SIZE = 192;

/**
 * Cuts the middle out of a photo and shrinks it to a small JPEG. Drawing it anew
 * also drops everything else the file carries, such as where it was taken.
 */
export async function shrinkPicture(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (side === 0) throw new Error('empty picture');
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d')!;
    // JPEG has no transparency, and see-through parts would turn black.
    context.fillStyle = '#e8d9b8';
    context.fillRect(0, 0, SIZE, SIZE);
    context.imageSmoothingQuality = 'high';
    // Faces usually sit above the middle of a tall photo.
    const top = (image.naturalHeight - side) * 0.35;
    context.drawImage(image, (image.naturalWidth - side) / 2, top, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
