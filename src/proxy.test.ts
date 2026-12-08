import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { proxy } from "@/proxy";

function request(path: string, method = "GET") {
  return new NextRequest(`https://bandschamber.test${path}`, { method });
}

describe("proxy access rules", () => {
  it.each(["/", "/music-toolkit", "/theory-lab", "/membership"])(
    "allows public page %s without a session",
    (path) => {
      const response = proxy(request(path));

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it.each([
    "/account",
    "/production-studio",
    "/prompt-library",
    "/tab-studio",
    "/daw",
    "/lyrics-library",
    "/song-studio",
  ])("redirects private page %s to sign-in", (path) => {
    const response = proxy(request(path));
    const location = new URL(response.headers.get("location") ?? "https://bandschamber.test");

    expect(response.status).toBe(307);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(path);
  });

  it.each(["/api/membership/plans", "/api/membership/config"])(
    "allows public membership metadata endpoint %s",
    (path) => {
      expect(proxy(request(path)).status).toBe(200);
    },
  );

  it("keeps membership mutations private", () => {
    const response = proxy(request("/api/membership/subscription", "POST"));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it("only exposes membership metadata for GET requests", () => {
    const response = proxy(request("/api/membership/plans", "POST"));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it("returns JSON unauthorized responses for private music APIs", () => {
    const response = proxy(request("/api/music/songs"));

    expect(response.status).toBe(401);
  });
});
