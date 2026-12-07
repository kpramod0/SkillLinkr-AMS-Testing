/**
 * Resolves a required database connection string from environment variables.
 * Fails securely in staging/production if required credentials are not configured.
 */
export function resolveRequiredDbUrl(
  envNames: string[],
  label: string,
  localDevFallback?: string
): string {
  for (const name of envNames) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }

  const isLocalDevOrTest =
    (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') &&
    process.env.APP_ENV !== 'staging' &&
    process.env.SKILLLINKR_ENV !== 'staging' &&
    !process.env.CI;

  if (isLocalDevOrTest && localDevFallback) {
    return localDevFallback;
  }

  throw new Error(
    `[DB-CONFIG-ERROR] Missing required database credential (${envNames.join(' | ')}) for ${label}. Localhost fallback is disabled outside local development/test.`
  );
}
