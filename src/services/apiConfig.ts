export interface ApiEnvConfig {
  VITE_API_BASE_URL?: string;
  VITE_APP_ENV?: string;
  MODE?: string;
  hostname?: string;
}

const PRODUCTION_API_HOSTS = new Set(['aquagrow.onrender.com']);

/**
 * Resolves and validates VITE_API_BASE_URL without any silent production fallback.
 */
export function resolveApiBaseUrl(env: ApiEnvConfig = {}): string {
  const raw = env.VITE_API_BASE_URL?.trim();
  if (!raw) {
    throw new Error(
      'Missing required VITE_API_BASE_URL configuration. Copy .env.example to .env and set VITE_API_BASE_URL.'
    );
  }

  const normalized = raw.replace(/\/+$/, '');
  const isStaging =
    env.VITE_APP_ENV === 'staging' ||
    env.MODE === 'staging' ||
    Boolean(env.hostname && env.hostname.toLowerCase().includes('staging'));

  if (isStaging) {
    let parsedHost = '';
    try {
      parsedHost = new URL(normalized).hostname.toLowerCase();
    } catch {
      throw new Error(`Invalid VITE_API_BASE_URL: "${normalized}"`);
    }
    if (PRODUCTION_API_HOSTS.has(parsedHost)) {
      throw new Error(
        `Blocked unsafe staging config: VITE_API_BASE_URL targets production host "${parsedHost}".`
      );
    }
  }

  return normalized;
}

/**
 * Builds a single normalized request URL from baseUrl + path, preventing duplicate /api/api/ segments.
 */
export function buildApiUrl(path: string, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  let cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (cleanBase.endsWith('/api') && (cleanPath === '/api' || cleanPath.startsWith('/api/') || cleanPath.startsWith('/api?'))) {
    cleanPath = cleanPath.slice(4) || '/';
  }
  return `${cleanBase}${cleanPath}`;
}

/**
 * Builds the root /api/health URL regardless of whether baseUrl ends in /api.
 */
export function buildHealthUrl(baseUrl: string): string {
  const root = baseUrl.replace(/\/+$/, '').replace(/\/api$/, '');
  return `${root}/api/health`;
}
