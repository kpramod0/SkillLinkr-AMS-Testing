/**
 * Multi-Tenant Architecture Phase 9: Branding Input & Asset Validation Utility
 */

import { BRANDING_ERROR_CODES } from './types';

// Email regex
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// UUID regex
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Validates website URL. Must be HTTPS, or HTTP for local testing.
 * Rejects credentials, javascript:, data:, vbscript:, etc.
 */
export function validateWebsiteUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (trimmed === '') return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('ftp:')
  ) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_URL);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_URL);
  }

  // Reject embedded credentials (user:password@)
  if (parsed.username || parsed.password) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_URL);
  }

  // Must be https: or http: (for local testing/fixtures)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_URL);
  }

  return parsed.toString();
}

/**
 * Validates support email. Normalized display format only.
 */
export function validateSupportEmail(rawEmail: string | null | undefined): string | null {
  if (!rawEmail) return null;
  const trimmed = rawEmail.trim().toLowerCase();
  if (trimmed === '') return null;

  if (!EMAIL_REGEX.test(trimmed)) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_EMAIL);
  }

  return trimmed;
}

/**
 * Sanitizes plain text fields by stripping script tags, HTML tags, and dangerous characters.
 */
export function sanitizePlainText(rawText: string | null | undefined, maxLen = 120): string | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  if (trimmed === '') return null;

  // Strip complete <script>...</script> blocks
  let cleaned = trimmed.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  // Strip any remaining HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');
  // Clean whitespace and linebreaks
  cleaned = cleaned.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

  if (cleaned === '') return null;
  return cleaned.slice(0, maxLen);
}

// Safe Tenant ID Regex: UUIDs or alphanumeric identifiers with hyphens/underscores
const SAFE_TENANT_ID_REGEX = /^[0-9a-zA-Z_-]{2,64}$/;

/**
 * Validates tenant identifier format (UUID or safe alphanumeric slug)
 */
export function validateTenantId(tenantId: string): string {
  if (!tenantId || typeof tenantId !== 'string' || !SAFE_TENANT_ID_REGEX.test(tenantId.trim())) {
    throw new Error(BRANDING_ERROR_CODES.BRANDING_STORAGE_PATH_INVALID);
  }
  return tenantId.trim().toLowerCase();
}

/**
 * Validates safe storage key and prevents path traversal (.., ../, etc.)
 */
export function validateStorageKey(path: string, tenantId: string): string {
  const normalizedTenantId = validateTenantId(tenantId);
  if (path.includes('..') || path.includes('\\') || path.startsWith('/')) {
    throw new Error(BRANDING_ERROR_CODES.BRANDING_STORAGE_PATH_INVALID);
  }

  // Must be confined within the tenant's folder
  if (!path.startsWith(`${normalizedTenantId}/`)) {
    throw new Error(BRANDING_ERROR_CODES.BRANDING_STORAGE_PATH_INVALID);
  }

  return path;
}

export interface FileValidationResult {
  valid: boolean;
  mimeType: string;
  extension: string;
}

/**
 * Strictly verifies whether a buffer is a safe SVG vector image without any scripts,
 * PHP execution blocks, XML external entities (XXE), or dangerous active content.
 */
export function validateSafeSvg(buffer: Buffer): boolean {
  if (!buffer || buffer.length === 0) return false;

  const text = buffer.toString('utf-8').trim();
  const lower = text.toLowerCase();

  // Must contain valid SVG structure
  if (!lower.includes('<svg') || !lower.includes('</svg>')) {
    return false;
  }

  // Strictly disallow PHP, server code execution, scripts, and dangerous tags
  const forbiddenPatterns = [
    '<?php', '<?=', '<%', '<script', 'language="php"',
    '<!doctype', '<!entity', 'system(', 'exec(', 'shell_exec',
    'passthru', 'eval(', 'base64_decode', 'javascript:', 'vbscript:',
    'data:text/html', '<iframe', '<object', '<embed', '<applet',
    'onload=', 'onerror=', 'onclick=', 'onmouseover=', 'onfocus=', 'onblur='
  ];

  for (const pattern of forbiddenPatterns) {
    if (lower.includes(pattern)) {
      return false;
    }
  }

  return true;
}

/**
 * Validates logo buffer magic bytes, size (max 5MB), and MIME type.
 * Supports SVG, PNG, JPEG, WEBP. Strictly rejects PHP, HTML, JS, and server executables.
 */
export function validateLogoFile(buffer: Buffer): FileValidationResult {
  const MAX_LOGO_SIZE = 5 * 1024 * 1024; // 5 MB

  if (!buffer || buffer.length === 0) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_FILE);
  }

  if (buffer.length > MAX_LOGO_SIZE) {
    throw new Error(BRANDING_ERROR_CODES.BRANDING_FILE_TOO_LARGE);
  }

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: 'image/png', extension: 'png' };
  }

  // 2. JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // 3. WEBP: RIFF .... WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return { valid: true, mimeType: 'image/webp', extension: 'webp' };
  }

  // 4. SVG: Clean vector format without active scripts/PHP
  if (validateSafeSvg(buffer)) {
    return { valid: true, mimeType: 'image/svg+xml', extension: 'svg' };
  }

  // Reject PHP, HTML, executables, or any unknown binary
  throw new Error(BRANDING_ERROR_CODES.BRANDING_FILE_TYPE_NOT_ALLOWED);
}

/**
 * Validates favicon buffer magic bytes, size (max 2MB), and MIME type.
 * Supports SVG, PNG, ICO, JPEG. Strictly rejects PHP, HTML, JS, and server executables.
 */
export function validateFaviconFile(buffer: Buffer): FileValidationResult {
  const MAX_FAVICON_SIZE = 2 * 1024 * 1024; // 2 MB

  if (!buffer || buffer.length === 0) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_FILE);
  }

  if (buffer.length > MAX_FAVICON_SIZE) {
    throw new Error(BRANDING_ERROR_CODES.BRANDING_FILE_TOO_LARGE);
  }

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: 'image/png', extension: 'png' };
  }

  // 2. ICO: 00 00 01 00
  if (buffer.length >= 4 && buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return { valid: true, mimeType: 'image/x-icon', extension: 'ico' };
  }

  // 3. JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // 4. SVG: Clean vector format without active scripts/PHP
  if (validateSafeSvg(buffer)) {
    return { valid: true, mimeType: 'image/svg+xml', extension: 'svg' };
  }

  // 5. WEBP: RIFF .... WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return { valid: true, mimeType: 'image/webp', extension: 'webp' };
  }

  throw new Error(BRANDING_ERROR_CODES.BRANDING_FILE_TYPE_NOT_ALLOWED);
}
