import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const AUTH_PAGES = new Set(["/login", "/register", "/forgot-password", "/reset-password", "/verify-email"]);
const PUBLIC_PREFIXES = ["/_next", "/favicon.ico"];
const LOGIN_REQUIRED_PREFIXES = [
  "/account",
  "/production-studio",
  "/prompt-library",
  "/lyrics-library",
  "/daw",
  "/song-studio",
  "/tab-studio",
];
const PUBLIC_MEMBERSHIP_APIS = new Set(["/api/membership/plans", "/api/membership/config"]);

function isPublicPath(pathname: string, method: string) {
  if (AUTH_PAGES.has(pathname)) {
    return true;
  }

  if (pathname.startsWith("/api/auth")) {
    return true;
  }

  if (method === "GET" && PUBLIC_MEMBERSHIP_APIS.has(pathname)) {
    return true;
  }

  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isLoginRequiredPath(pathname: string) {
  return LOGIN_REQUIRED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Signed Better Auth session cookie — no DB round-trip in the edge proxy.
  const hasSession = Boolean(getSessionCookie(request));

  if (isPublicPath(pathname, request.method)) {
    // Auth pages decide for themselves (they run a real session lookup), so a
    // stale or revoked cookie can't bounce visitors between "/" and "/login".
    return NextResponse.next();
  }

  if (!hasSession && pathname.startsWith("/api/music")) {
    return NextResponse.json({ error: "Unauthorized", details: null }, { status: 401 });
  }

  if (!hasSession && (pathname.startsWith("/api/") || isLoginRequiredPath(pathname))) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!.*\\..*).*)", "/api/music/:path*"],
};
