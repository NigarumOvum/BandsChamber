export function getSiteUrl(): URL {
  const configuredUrl = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.APP_BASE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ].find((value) => value?.trim())?.trim();

  if (!configuredUrl) return new URL("http://localhost:3000");

  return new URL(
    /^https?:\/\//i.test(configuredUrl) ? configuredUrl : `https://${configuredUrl}`,
  );
}
