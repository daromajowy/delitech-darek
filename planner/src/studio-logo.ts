const prefix = 'data:image/png;base64,';
const maxLength = 80000;

// Keep a self-contained, bounded raster. No original file, metadata or external URL in the brief.
export async function prepareStudioLogo(file: File, budget: number): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size)
    throw new Error('Wybierz logo w formacie PNG, JPG lub WebP.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Logo może mieć maksymalnie 5 MB.');
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Nie można odczytać obrazu. Wybierz inny plik.');
  });
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || image.width * image.height > 40000000) throw new Error('Wybierz mniejszy obraz logo.');
    let scale = Math.min(1, 640 / image.width, 200 / image.height);
    for (let attempt = 0; attempt < 5; attempt++, scale *= .75) {
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL('image/png');
      if (png.startsWith(prefix) && png.length <= Math.min(maxLength, budget)) return png;
    }
    throw new Error('Za mało miejsca w projekcie. Wybierz mniejsze logo.');
  } finally {
    image.close();
  }
}

// Read PNG IHDR without a DOM so PDF and workbook exports use the same proportions.
export function logoSize(data: string, maxWidth: number, maxHeight: number) {
  if (!data.startsWith(prefix) || data.length > maxLength) throw new Error('Nieprawidłowe logo pracowni.');
  const bytes = Uint8Array.from(atob(data.slice(prefix.length, prefix.length + 32)), c => c.charCodeAt(0));
  const header = new DataView(bytes.buffer);
  const w = header.getUint32(16), h = header.getUint32(20);
  if (!w || !h || w > 640 || h > 200) throw new Error('Nieprawidłowy rozmiar logo pracowni.');
  const scale = Math.min(maxWidth / w, maxHeight / h);
  return { width: w * scale, height: h * scale };
}
