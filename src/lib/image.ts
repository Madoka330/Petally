export interface CompressedFlowerPhoto {
  photoUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
  originalSizeKb: number;
  compressedSizeKb: number;
}

/**
 * 在浏览器本地用 Canvas 压缩照片，生成主标本图（最大边 1280px）和轻量缩略图（最大边 420px）。
 * 既能让 IndexedDB 存下几百张花照不卡顿，也能在阶段 3 发给视觉大模型时省流量、提速度。
 */
export async function compressFlowerPhoto(
  file: File
): Promise<CompressedFlowerPhoto> {
  const originalSizeKb = Math.max(1, Math.round(file.size / 1024));
  const source = await loadImageSource(file);

  try {
    const main = renderScaledJpeg(source.drawable, source.width, source.height, 1280, 0.82);
    const thumb = renderScaledJpeg(source.drawable, source.width, source.height, 420, 0.78);

    return {
      photoUrl: main.dataUrl,
      thumbUrl: thumb.dataUrl,
      width: main.width,
      height: main.height,
      originalSizeKb,
      compressedSizeKb: estimateDataUrlKb(main.dataUrl),
    };
  } finally {
    source.cleanup();
  }
}

interface LoadedSource {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function loadImageSource(file: File): Promise<LoadedSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        drawable: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // 某些特殊格式回退到 <img> 解码
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("无法读取这张图片，请换一张常见格式（JPG / PNG / WebP）试试。"));
    el.src = objectUrl;
  });

  return {
    drawable: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function renderScaledJpeg(
  drawable: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxEdge: number,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const longest = Math.max(srcWidth, srcHeight);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("当前浏览器不支持画布压缩，请更新浏览器后再试。");
  }

  // 先铺一层档案纸白底，避免带透明通道的 PNG 转成 JPEG 时背景变黑
  ctx.fillStyle = "#F6F7F2";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(drawable, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL("image/jpeg", quality),
    width,
    height,
  };
}

function estimateDataUrlKb(dataUrl: string): number {
  const base64Start = dataUrl.indexOf(",");
  const base64Length = base64Start >= 0 ? dataUrl.length - base64Start - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Length * 3) / 4 / 1024));
}

export function formatTodaySpecimenDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}
