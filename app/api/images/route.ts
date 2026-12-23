import { NextResponse } from "next/server";

const CACHE_TTL_MS = 2 * 60 * 1000; // 2분
const imagesCache = new Map<
  string,
  { data: { images: unknown[] }; expiresAt: number }
>();

export async function GET(req: Request) {
  const base = process.env.APPS_SCRIPT_EXEC_URL?.trim();
  if (!base)
    return NextResponse.json(
      { error: "Missing APPS_SCRIPT_EXEC_URL" },
      { status: 500 },
    );

  const { searchParams } = new URL(req.url);
  const folderId = searchParams.get("folderId");

  if (!folderId) {
    return NextResponse.json({ error: "folderId required" }, { status: 400 });
  }

  const now = Date.now();
  const past = searchParams.get("past") === "1";
  const cacheKey = (past ? "past:" : "current:") + folderId;
  const cached = imagesCache.get(cacheKey);
  if (
    cached &&
    cached.expiresAt > now &&
    cached.expiresAt - CACHE_TTL_MS >= Number(searchParams.get("since") || 0)
  ) {
    return NextResponse.json(cached.data, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const urlObj = new URL(base);
    urlObj.searchParams.set("action", past ? "pastImages" : "images");
    if (Number(searchParams.get("since")) > now - 300000)
      urlObj.searchParams.set("refresh", "1");
    urlObj.searchParams.set("folderId", folderId);
    const res = await fetch(urlObj.toString(), {
      cache: "no-store",
      redirect: "follow",
    });

    if (!res.ok) {
      const text = await res.text();
      console.error("GAS images error:", res.status, text.substring(0, 200));
      return NextResponse.json(
        { error: `GAS error: ${res.status}`, images: [] },
        { status: 502 },
      );
    }

    const data = await res.json();
    if (past && data?.archive !== true) {
      return NextResponse.json(
        { error: "archive_unavailable" },
        { status: 502 },
      );
    }
    if (!Array.isArray(data?.images))
      return NextResponse.json(
        { error: "Invalid image response" },
        { status: 502 },
      );
    imagesCache.set(cacheKey, { data, expiresAt: now + CACHE_TTL_MS });
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Images fetch error:", message);
    return NextResponse.json({ error: message, images: [] }, { status: 500 });
  }
}
