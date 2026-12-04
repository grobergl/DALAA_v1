import { NextResponse, type NextRequest } from "next/server";
import { refusedWhileViewing } from "@/auth/view-as-paths";
import { VIEW_AS_COOKIE } from "@/auth/view-as-cookie";

/**
 * While an admin views as someone (D-053), API changes are refused before
 * they run (src/auth/view-as-paths.ts). Only the cookie's presence is
 * checked here; a forged one can only refuse its own holder's changes.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(VIEW_AS_COOKIE)) return NextResponse.next();
  if (!refusedWhileViewing(request.method, request.nextUrl.pathname)) return NextResponse.next();
  return NextResponse.json(
    { reason: "You're viewing DALAA as someone else, so nothing can be changed. Exit View as first." },
    { status: 403 },
  );
}

export const config = { matcher: "/api/:path*" };
