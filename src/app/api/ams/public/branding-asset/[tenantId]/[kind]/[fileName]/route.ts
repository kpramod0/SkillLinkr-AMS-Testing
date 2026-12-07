import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ tenantId: string; kind: string; fileName: string }> },
) {
  const { tenantId, kind, fileName } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId) ||
      !["logo", "favicon"].includes(kind) ||
      !/^[a-zA-Z0-9_.-]+$/.test(fileName) || fileName.includes("..")) {
    return new NextResponse(null, { status: 400 });
  }

  const storageOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!storageOrigin) return new NextResponse(null, { status: 503 });
  const key = `${tenantId}/${kind}/${fileName}`;
  try {
    const response = await fetch(
      `${storageOrigin.replace(/\/$/, "")}/storage/v1/object/public/tenant-branding/${key}`,
      { signal: AbortSignal.timeout(3000), cache: "no-store" },
    );
    if (!response.ok) return new NextResponse(null, { status: response.status === 404 ? 404 : 502 });
    let contentType = response.headers.get("content-type") || "application/octet-stream";
    if (fileName.endsWith(".ico") && !contentType.startsWith("image/")) {
      contentType = "image/x-icon";
    }
    const isImage = contentType.startsWith("image/") || fileName.endsWith(".ico") || fileName.endsWith(".svg") || fileName.endsWith(".png") || fileName.endsWith(".webp");
    if (!isImage) return new NextResponse(null, { status: 502 });
    return new NextResponse(response.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
