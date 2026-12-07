import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const folderPath = path.join(process.cwd(), "test-photos");

  try {
    const entries = await readdir(folderPath, { withFileTypes: true });
    const imageFiles = entries.filter(
      (entry) =>
        entry.isFile() &&
        IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    );

    const files = await Promise.all(
      imageFiles.map(async (entry) => {
        const fullPath = path.join(folderPath, entry.name);
        const info = await stat(fullPath);
        return {
          name: entry.name,
          sizeKb: Math.max(1, Math.round(info.size / 1024)),
          modifiedAt: info.mtimeMs,
          url: `/api/dev/test-photos/${encodeURIComponent(entry.name)}`,
        };
      })
    );

    files.sort((a, b) => b.modifiedAt - a.modifiedAt);

    return NextResponse.json({
      folderPath,
      files,
    });
  } catch {
    return NextResponse.json({
      folderPath,
      files: [],
    });
  }
}
