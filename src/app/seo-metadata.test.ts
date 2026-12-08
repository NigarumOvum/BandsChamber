import { afterEach, describe, expect, it } from "vitest";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { getSiteUrl } from "@/lib/site-url";

const ENV_KEYS = [
  "NEXT_PUBLIC_SITE_URL",
  "APP_BASE_URL",
  "NEXT_PUBLIC_APP_URL",
  "BETTER_AUTH_URL",
  "VERCEL_PROJECT_PRODUCTION_URL",
  "VERCEL_URL",
] as const;

const previousEnv = new Map<string, string | undefined>();

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  previousEnv.clear();
});

describe("public SEO routes", () => {
  it("publishes only canonical public pages in the sitemap", () => {
    for (const key of ENV_KEYS) {
      previousEnv.set(key, process.env[key]);
      delete process.env[key];
    }
    process.env.NEXT_PUBLIC_SITE_URL = "https://studio.example";

    expect(sitemap().map((entry) => new URL(entry.url).pathname)).toEqual([
      "/",
      "/membership",
    ]);
  });

  it("allows a crawler to find the sitemap but blocks API paths", () => {
    for (const key of ENV_KEYS) {
      previousEnv.set(key, process.env[key]);
      delete process.env[key];
    }
    process.env.NEXT_PUBLIC_SITE_URL = "https://studio.example";

    expect(robots()).toEqual({
      rules: {
        userAgent: "*",
        allow: "/",
        disallow: "/api/",
      },
      sitemap: "https://studio.example/sitemap.xml",
    });
  });

  it("uses the configured production Vercel host when no public URL is set", () => {
    for (const key of ENV_KEYS) {
      previousEnv.set(key, process.env[key]);
      delete process.env[key];
    }
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "studio.example";

    expect(getSiteUrl().toString()).toBe("https://studio.example/");
  });
});
