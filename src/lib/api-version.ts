export const CURRENT_API_VERSION = '1';
export const API_V1_PREFIX = '/api/v1';

/**
 * Builds a canonical versioned API URL (e.g. apiV1('/public/status') -> '/api/v1/public/status').
 */
export function apiV1(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized === API_V1_PREFIX || normalized.startsWith(`${API_V1_PREFIX}/`)) {
    return normalized;
  }
  if (normalized.startsWith('/api/')) {
    return `${API_V1_PREFIX}${normalized.slice(4)}`;
  }
  return `${API_V1_PREFIX}${normalized}`;
}
