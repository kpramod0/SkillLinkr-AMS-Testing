import { CUSTOM_DOMAIN_ERROR_CODES } from './types';

// Common multi-part public suffixes
const MULTI_PART_SUFFIXES = new Set([
  'ac.in',
  'co.in',
  'edu.in',
  'gov.in',
  'net.in',
  'org.in',
  'co.uk',
  'ac.uk',
  'org.uk',
  'gov.uk',
  'com.au',
  'edu.au',
  'gov.au',
  'co.nz',
  'ac.nz',
  'co.za',
  'ac.za',
  'co.jp',
  'ac.jp',
]);

// Single-part TLDs that cannot be bare
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int',
  'io', 'co', 'in', 'ai', 'app', 'dev', 'uk', 'ca',
  'de', 'fr', 'jp', 'au', 'ch', 'eu', 'tech', 'xyz', 'info'
]);

export interface CustomDomainValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  errorCode?: string;
}

/**
 * Authoritative validator for custom university domains.
 * Rejects schemes, paths, ports, credentials, wildcards, IPs, reserved hostnames,
 * and bare public suffixes.
 */
export function validateCustomHostname(rawInput: string | null | undefined): CustomDomainValidationResult {
  if (!rawInput || typeof rawInput !== 'string') {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname is required.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 1. Reject CR/LF, newlines, and control characters
  if (/[\r\n\t\0]/.test(rawInput)) {
    return {
      valid: false,
      normalized: '',
      error: 'CR/LF or control characters are not allowed.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 2. Reject whitespace
  if (/\s/.test(rawInput)) {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname must not contain whitespace.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 3. Reject URL schemes (http://, https://, etc.)
  if (rawInput.includes('://') || /^[a-zA-Z]+:/.test(rawInput)) {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname must not include a protocol scheme (e.g. https://).',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 4. Reject paths, query parameters, hashes
  if (rawInput.includes('/') || rawInput.includes('\\') || rawInput.includes('?') || rawInput.includes('#')) {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname must not contain path, query, or fragment characters.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 5. Reject email or user credentials (@)
  if (rawInput.includes('@')) {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname must not contain credentials or email addresses.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 6. Reject ports (:)
  if (rawInput.includes(':')) {
    return {
      valid: false,
      normalized: '',
      error: 'Hostname must not specify a port number.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 7. Reject wildcards (*)
  if (rawInput.includes('*')) {
    return {
      valid: false,
      normalized: '',
      error: 'Wildcard hostnames are not supported.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  let normalized = rawInput.trim().toLowerCase();

  // 8. Safely strip trailing dot (DNS root) if present
  if (normalized.endsWith('.')) {
    normalized = normalized.slice(0, -1);
  }

  // 9. Length checks
  if (normalized.length < 4 || normalized.length > 253) {
    return {
      valid: false,
      normalized,
      error: 'Hostname must be between 4 and 253 characters.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 10. Reject localhost
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) {
    return {
      valid: false,
      normalized,
      error: 'Localhost is not an eligible custom domain.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 11. Reject IP addresses (IPv4 & IPv6)
  const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(normalized);
  if (isIpv4 || normalized.startsWith('[') || /^[0-9a-f:]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'IP addresses cannot be used as custom domains.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  // 12. Strict ASCII domain regex validation
  // Each label: 1-63 chars, letters/digits, hyphens only in middle
  const domainRegex = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
  if (!domainRegex.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Hostname contains invalid characters or malformed labels.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_INVALID_SYNTAX,
    };
  }

  const parts = normalized.split('.');

  // 13. Public suffix / bare TLD safety check
  // Must have at least two labels
  if (parts.length < 2) {
    return {
      valid: false,
      normalized,
      error: 'Hostname must be a fully qualified domain name.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX,
    };
  }

  // Reject bare single-part TLD (e.g. "com", "in")
  if (parts.length === 1 || COMMON_TLDS.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Bare top-level domains are not permitted.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX,
    };
  }

  // Reject bare multi-part public suffix (e.g. "ac.in", "co.in")
  if (MULTI_PART_SUFFIXES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Bare public suffixes are not permitted.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX,
    };
  }

  // If ends with a multi-part suffix like .ac.in, require at least 3 labels (e.g. foo.kiit.ac.in)
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_SUFFIXES.has(lastTwo)) {
    if (parts.length < 3) {
      return {
        valid: false,
        normalized,
        error: 'Hostname must be a registered domain or subdomain, not a public suffix.',
        errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_PUBLIC_SUFFIX,
      };
    }
  }

  // 14. Reserved SkillLinkr domains check
  // Custom domains cannot be under skilllinkr.com (those are reserved DEFAULT domains)
  if (normalized === 'skilllinkr.com' || normalized.endsWith('.skilllinkr.com')) {
    return {
      valid: false,
      normalized,
      error: 'SkillLinkr platform domains cannot be claimed as custom domains.',
      errorCode: CUSTOM_DOMAIN_ERROR_CODES.CUSTOM_DOMAIN_RESERVED,
    };
  }

  return {
    valid: true,
    normalized,
  };
}
