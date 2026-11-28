// Browser only: a photo from the camera or gallery, resized (1280 px by default) and saved as a JPEG data URL under
// about 700 kB by default (guarantee photos, refund receipts; lot photos ask for less). The server checks again.
export async function shrinkImage(file: File, opts: { maxSide?: number; maxBytes?: number } = {}): Promise<string> {
  const maxSide = opts.maxSide ?? 1280, maxBytes = opts.maxBytes ?? 700_000;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    let q = 0.72, out = c.toDataURL("image/jpeg", q);
    while (out.length > maxBytes && q > 0.35) { q -= 0.12; out = c.toDataURL("image/jpeg", q); }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
