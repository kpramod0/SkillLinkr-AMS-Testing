/**
 * SkillLinkr AMS Web Security Standards: Security Headers, Strict CSP, and CSRF/CORS Origin Validation
 */

import { NextResponse } from 'next/server';

export interface CspOptions {
  isAirgapped?: boolean;
  allowedConnectHosts?: string[];
  allowedImageHosts?: string[];
}

export function buildContentSecurityPolicy(options: CspOptions = {}): string {
  const { isAirgapped = false, allowedConnectHosts = [], allowedImageHosts = [] } = options;

  if (isAirgapped) {
    // Air-gapped CSP: Strictly zero public internet or cloud hostnames
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; ');
  }

  // Connected Production CSP: Permitted domains only
  const connectHosts = [
    "'self'",
    'https://*.supabase.co',
    'https://*.supabase.in',
    'wss://*.supabase.co',
    'wss://*.supabase.in',
    'https://*.upstash.io',
    ...allowedConnectHosts,
  ].join(' ');

  const imageHosts = [
    "'self'",
    'data:',
    'blob:',
    'https://*.supabase.co',
    'https://*.supabase.in',
    'https://avatars.githubusercontent.com',
    'https://assets.leetcode.com',
    'https://userpic.codeforces.org',
    ...allowedImageHosts,
  ].join(' ');

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.supabase.co",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imageHosts}`,
    "font-src 'self' data:",
    `connect-src ${connectHosts}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

/**
 * Standard Production HTTP Security Headers
 */
export function getStandardSecurityHeaders(options: CspOptions = {}): Record<string, string> {
  return {
    'Content-Security-Policy': buildContentSecurityPolicy(options),
    'X-Frame-Options': 'SAMEORIGIN',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(self), payment=(), usb=()',
    'X-Permitted-Cross-Domain-Policies': 'none',
  };
}

/**
 * CSRF & Origin Validation Utility for State-Changing Requests (POST, PUT, DELETE, PATCH)
 */
export function validateRequestOrigin(
  request: Request,
  options: { allowedHosts?: string[]; isAirgapped?: boolean } = {}
): { valid: boolean; reason?: string } {
  const method = request.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return { valid: true };
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('host');

  if (!origin) {
    const referer = request.headers.get('referer');
    if (!referer) {
      const authHeader = request.headers.get('authorization');
      if (authHeader) {
        return { valid: true };
      }
      return { valid: false, reason: 'Missing origin and referer headers on state-changing browser request' };
    }

    try {
      const refUrl = new URL(referer);
      if (host && refUrl.host !== host) {
        return { valid: false, reason: `Referer host '${refUrl.host}' does not match request host '${host}'` };
      }
      return { valid: true };
    } catch {
      return { valid: false, reason: 'Malformed referer header' };
    }
  }

  try {
    const originUrl = new URL(origin);
    const originHost = originUrl.host;

    if (host && originHost === host) {
      return { valid: true };
    }

    const allowed = options.allowedHosts || [
      'skilllinkr.com',
      'www.skilllinkr.com',
      'ams.skilllinkr.com',
      'localhost:3000',
      'localhost:3001',
      '127.0.0.1:3000',
      '127.0.0.1:3001',
    ];

    if (allowed.some(h => originHost === h || originHost.endsWith(`.${h}`))) {
      return { valid: true };
    }

    return { valid: false, reason: `Untrusted origin '${origin}'` };
  } catch {
    return { valid: false, reason: 'Malformed origin header' };
  }
}

/**
 * CORS Header Resolver with Explicit Origin Validation (No Wildcard with Credentials)
 */
export function getCorsHeaders(
  requestOrigin: string | null,
  allowedOrigins: string[] = []
): Record<string, string> {
  const defaultAllowed = [
    'https://www.skilllinkr.com',
    'https://skilllinkr.com',
    'https://ams.skilllinkr.com',
    'http://localhost:3000',
    'http://localhost:3001',
    ...allowedOrigins,
  ];

  const isAllowed = requestOrigin && defaultAllowed.includes(requestOrigin);

  if (isAllowed) {
    return {
      'Access-Control-Allow-Origin': requestOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Correlation-ID, X-Tenant-ID',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Max-Age': '86400',
    };
  }

  return {
    'Access-Control-Allow-Origin': 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
}
