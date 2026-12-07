import type { GeoPoint } from "@/types/flower";

export interface ExtractedPhotoMeta {
  coordinates?: GeoPoint;
  capturedAt?: string;
}

/**
 * 轻量纯前端 JPEG EXIF 解析器：
 * 在 Canvas 压缩照片之前（Canvas 会剥离 EXIF），从原始文件提取拍摄日期与 GPS 经纬度。
 * 对于 PNG / WebP 或已被聊天软件抹掉 EXIF 的照片，会安静返回空对象而不报错。
 */
export async function extractExifMetadata(
  file: File
): Promise<ExtractedPhotoMeta> {
  try {
    // EXIF APP1 通常位于文件最前 128 KB 内，不必把整张十几 MB 原图全读进内存
    const slice = file.slice(0, 131072);
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);

    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return {};
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);

      // SOS (0xDA) 或 EOI (0xD9) 意味着进入图像像素区，不再有头部元数据
      if (marker === 0xda || marker === 0xd9) break;

      const segmentLength = view.getUint16(offset + 2, false);
      if (segmentLength < 2 || offset + 2 + segmentLength > view.byteLength) {
        break;
      }

      // APP1 (0xE1) 且前 6 字节为 "Exif\0\0"
      if (
        marker === 0xe1 &&
        segmentLength >= 16 &&
        readAscii(view, offset + 4, 4) === "Exif" &&
        view.getUint16(offset + 8, false) === 0x0000
      ) {
        const tiffStart = offset + 10;
        return parseTiffBlock(view, tiffStart);
      }

      offset += 2 + segmentLength;
    }
  } catch {
    return {};
  }

  return {};
}

function parseTiffBlock(
  view: DataView,
  tiffStart: number
): ExtractedPhotoMeta {
  if (tiffStart + 8 > view.byteLength) return {};

  const byteOrder = view.getUint16(tiffStart, false);
  const littleEndian = byteOrder === 0x4949;
  if (!littleEndian && byteOrder !== 0x4d4d) return {};

  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return {};

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0 = readIfdEntries(view, tiffStart, tiffStart + ifd0Offset, littleEndian);

  let dateStr = readAsciiEntry(view, tiffStart, ifd0.get(0x0132));
  let coordinates: GeoPoint | undefined;

  const exifPointer = ifd0.get(0x8769);
  if (exifPointer) {
    const exifOffset = readUint32Value(view, exifPointer, littleEndian);
    if (exifOffset !== null) {
      const exifIfd = readIfdEntries(
        view,
        tiffStart,
        tiffStart + exifOffset,
        littleEndian
      );
      const originalDate = readAsciiEntry(view, tiffStart, exifIfd.get(0x9003));
      if (originalDate) dateStr = originalDate;
    }
  }

  const gpsPointer = ifd0.get(0x8825);
  if (gpsPointer) {
    const gpsOffset = readUint32Value(view, gpsPointer, littleEndian);
    if (gpsOffset !== null) {
      const gpsIfd = readIfdEntries(
        view,
        tiffStart,
        tiffStart + gpsOffset,
        littleEndian
      );
      coordinates = parseGpsIfd(view, tiffStart, gpsIfd, littleEndian);
    }
  }

  return {
    capturedAt: formatExifDate(dateStr),
    coordinates,
  };
}

interface IfdEntry {
  type: number;
  count: number;
  valueOffsetFieldPos: number;
}

function readIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdPos: number,
  littleEndian: boolean
): Map<number, IfdEntry> {
  const map = new Map<number, IfdEntry>();
  if (ifdPos < tiffStart || ifdPos + 2 > view.byteLength) return map;

  const count = view.getUint16(ifdPos, littleEndian);
  for (let i = 0; i < count; i++) {
    const entryPos = ifdPos + 2 + i * 12;
    if (entryPos + 12 > view.byteLength) break;
    const tag = view.getUint16(entryPos, littleEndian);
    const type = view.getUint16(entryPos + 2, littleEndian);
    const valueCount = view.getUint32(entryPos + 4, littleEndian);
    map.set(tag, {
      type,
      count: valueCount,
      valueOffsetFieldPos: entryPos + 8,
    });
  }
  return map;
}

function readUint32Value(
  view: DataView,
  entry: IfdEntry,
  littleEndian: boolean
): number | null {
  if (entry.valueOffsetFieldPos + 4 > view.byteLength) return null;
  if (entry.type === 4) {
    return view.getUint32(entry.valueOffsetFieldPos, littleEndian);
  }
  if (entry.type === 3) {
    return view.getUint16(entry.valueOffsetFieldPos, littleEndian);
  }
  return null;
}

function readAsciiEntry(
  view: DataView,
  tiffStart: number,
  entry: IfdEntry | undefined
): string | undefined {
  if (!entry || entry.type !== 2 || entry.count === 0) return undefined;
  const start =
    entry.count <= 4
      ? entry.valueOffsetFieldPos
      : tiffStart + view.getUint32(entry.valueOffsetFieldPos, false);
  // Note: ASCII offset uses the TIFF endianness, handle cleanly in caller when >4
  if (entry.count <= 4) {
    return readAscii(view, start, entry.count).replace(/\0+$/, "").trim();
  }
  // Try reading with little-endian / big-endian safely via byte-order header
  const littleEndian = view.getUint16(tiffStart, false) === 0x4949;
  const offset = tiffStart + view.getUint32(entry.valueOffsetFieldPos, littleEndian);
  if (offset < tiffStart || offset + entry.count > view.byteLength) {
    return undefined;
  }
  return readAscii(view, offset, entry.count).replace(/\0+$/, "").trim();
}

function parseGpsIfd(
  view: DataView,
  tiffStart: number,
  gpsIfd: Map<number, IfdEntry>,
  littleEndian: boolean
): GeoPoint | undefined {
  const latRef = readAsciiEntry(view, tiffStart, gpsIfd.get(0x0001));
  const latVals = readRationals(view, tiffStart, gpsIfd.get(0x0002), littleEndian);
  const lngRef = readAsciiEntry(view, tiffStart, gpsIfd.get(0x0003));
  const lngVals = readRationals(view, tiffStart, gpsIfd.get(0x0004), littleEndian);

  if (!latRef || !lngRef || !latVals || !lngVals) return undefined;

  let lat = latVals[0] + latVals[1] / 60 + latVals[2] / 3600;
  let lng = lngVals[0] + lngVals[1] / 60 + lngVals[2] / 3600;

  if (latRef.toUpperCase() === "S") lat = -lat;
  if (lngRef.toUpperCase() === "W") lng = -lng;

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return undefined;
  }

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    source: "exif",
  };
}

function readRationals(
  view: DataView,
  tiffStart: number,
  entry: IfdEntry | undefined,
  littleEndian: boolean
): [number, number, number] | null {
  if (!entry || entry.type !== 5 || entry.count < 3) return null;
  const offset = tiffStart + view.getUint32(entry.valueOffsetFieldPos, littleEndian);
  if (offset < tiffStart || offset + 24 > view.byteLength) return null;

  const out: number[] = [];
  for (let i = 0; i < 3; i++) {
    const num = view.getUint32(offset + i * 8, littleEndian);
    const den = view.getUint32(offset + i * 8 + 4, littleEndian);
    if (den === 0) return null;
    out.push(num / den);
  }
  return [out[0], out[1], out[2]];
}

function readAscii(view: DataView, start: number, length: number): string {
  const end = Math.min(start + length, view.byteLength);
  let out = "";
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(view.getUint8(i));
  }
  return out;
}

function formatExifDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})/);
  if (!match) return undefined;
  return `${match[1]}.${match[2]}.${match[3]}`;
}

/** 计算两点之间的地球表面距离（单位：米），用于优先浮出“附近用过的自定义地名” */
export function distanceInMeters(
  a: Pick<GeoPoint, "lat" | "lng">,
  b: Pick<GeoPoint, "lat" | "lng">
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
