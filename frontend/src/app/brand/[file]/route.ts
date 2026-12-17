import { NextResponse, type NextRequest } from "next/server";
import { darkLogoSrc, shareLogoSrc } from "@/api/brand";
import { getSiteContent } from "@/api/site-content-cache";

/**
 * Fixed links to the logos set on Website editor → Branding, for places that cannot ask the database:
 * link previews (Open Graph, X), Google's structured data and the emails. They serve the current file, so a
 * new logo shows there without changing any page.
 *
 * - /brand/logo-square: the square logo (link previews, Google)
 * - /brand/logo-dark: the logo for dark backgrounds (the emails' header)
 */
const FILES = {
  "logo-square": shareLogoSrc,
  "logo-dark": darkLogoSrc,
} as const;

export async function GET(request: NextRequest, { params }: RouteContext<"/brand/[file]">) {
  const { file } = await params;
  if (!(file in FILES)) return new NextResponse(null, { status: 404 });
  const src = FILES[file as keyof typeof FILES]((await getSiteContent()).general);
  if (!src) return new NextResponse(null, { status: 404 });

  // Uploads are stored under a new name each time, so a file's bytes never change and can be kept.
  const upstream = await fetch(new URL(src, request.url), { cache: "force-cache" });
  if (!upstream.ok || !upstream.body) return new NextResponse(null, { status: 502 });
  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/png",
      // Short, so a new logo reaches link previews and inboxes soon after it is saved.
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}
