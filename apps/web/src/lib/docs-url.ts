const DEFAULT_PROD_DOCS_ORIGIN = "https://docs.getpillar.in";

/**
 * Resolves the documentation portal URL cleanly for both local dev proxy (`/docs`)
 * and production split hosting (Cloudflare Pages at `https://docs.getpillar.in`).
 */
export function resolveDocsUrl(
  pathname = "/docs",
  overrides?: { docsOrigin?: string; isDev?: boolean },
): string {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const configuredOrigin = (
    overrides?.docsOrigin ??
    (import.meta.env.VITE_DOCS_URL as string | undefined)
  )?.trim();

  if (configuredOrigin) {
    return `${configuredOrigin.replace(/\/+$/, "")}${normalizedPath}`;
  }

  const isDev = overrides?.isDev ?? import.meta.env.DEV;
  if (isDev) {
    return normalizedPath;
  }

  return `${DEFAULT_PROD_DOCS_ORIGIN}${normalizedPath}`;
}
