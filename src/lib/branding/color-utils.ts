/**
 * Multi-Tenant Architecture Phase 9: Color Validation & Accessibility Contrast Utility
 */

import { BRANDING_ERROR_CODES } from './types';

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * Validates and normalizes a hex color string to uppercase #RRGGBB.
 * Rejects any non-conforming formats (rgb, hsl, names, CSS injections, malformed hex).
 */
export function normalizeAndValidateHexColor(rawColor: string | null | undefined): string | null {
  if (rawColor === null || rawColor === undefined) {
    return null;
  }

  const trimmed = rawColor.trim();
  if (trimmed === '') {
    return null;
  }

  // Reject malicious injections or non-hex characters
  if (
    trimmed.includes(';') ||
    trimmed.includes('(') ||
    trimmed.includes(')') ||
    trimmed.includes('<') ||
    trimmed.includes('>') ||
    trimmed.includes('"') ||
    trimmed.includes("'") ||
    trimmed.includes('url') ||
    trimmed.includes('var') ||
    trimmed.includes('calc')
  ) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_COLOR);
  }

  if (!HEX_COLOR_REGEX.test(trimmed)) {
    throw new Error(BRANDING_ERROR_CODES.INVALID_BRANDING_COLOR);
  }

  return trimmed.toUpperCase();
}

/**
 * Converts a normalized #RRGGBB string to sRGB components [0..1]
 */
function hexToSrgb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

/**
 * Calculates relative luminance according to WCAG 2.1
 */
export function calculateRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToSrgb(hex);

  const toLinear = (c: number) => {
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };

  const R = toLinear(r);
  const G = toLinear(g);
  const B = toLinear(b);

  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

/**
 * Calculates contrast ratio between two hex colors (1:1 to 21:1)
 */
export function calculateContrastRatio(hex1: string, hex2: string): number {
  const lum1 = calculateRelativeLuminance(hex1);
  const lum2 = calculateRelativeLuminance(hex2);

  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);

  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Selects the safest accessible foreground color (#FFFFFF or #0F172A)
 * for a given background accent color.
 */
export function getSafeForegroundForBackground(bgHex: string): string {
  const normalizedBg = normalizeAndValidateHexColor(bgHex);
  if (!normalizedBg) return '#FFFFFF';

  const whiteContrast = calculateContrastRatio(normalizedBg, '#FFFFFF');
  const darkContrast = calculateContrastRatio(normalizedBg, '#0F172A');

  // Choose the foreground with higher contrast
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
}

/**
 * Generates safe CSS variables dictionary for tenant branding
 */
export function generateTenantCssVariables(branding: {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  primaryForeground: string;
  secondaryForeground: string;
  accentForeground: string;
}): Record<string, string> {
  return {
    '--tenant-primary': branding.primaryColor,
    '--tenant-secondary': branding.secondaryColor,
    '--tenant-accent': branding.accentColor,
    '--tenant-primary-foreground': branding.primaryForeground,
    '--tenant-secondary-foreground': branding.secondaryForeground,
    '--tenant-accent-foreground': branding.accentForeground,
  };
}
