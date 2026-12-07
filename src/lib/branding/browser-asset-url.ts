/** Serve local Supabase branding images through AMS so the browser uses its own origin. */
export function browserBrandingAssetUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || parsed.port !== "54331") return url;
    const match = parsed.pathname.match(/^\/storage\/v1\/object\/public\/tenant-branding\/([0-9a-f-]{36})\/(logo|favicon)\/([a-zA-Z0-9_.-]+)$/);
    if (!match) return url;
    return `/api/ams/public/branding-asset/${match[1]}/${match[2]}/${match[3]}`;
  } catch {
    return url;
  }
}
