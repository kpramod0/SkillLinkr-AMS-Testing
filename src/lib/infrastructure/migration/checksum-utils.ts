/**
 * Multi-Tenant Architecture Phase 14: Tenant Migration
 * Deterministic Checksum & Row Normalization Utilities
 */

import { createHash } from 'crypto';

function formatDateOnly(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class ChecksumUtils {
  /**
   * Hashes a raw Buffer or string using SHA-256
   */
  static sha256(data: Buffer | string): string {
    return createHash('sha256').update(data).digest('hex');
  }

  /**
   * Normalizes a field value for deterministic comparison across providers
   */
  static normalizeValue(val: any): any {
    if (val === null || val === undefined) {
      return null;
    }
    if (val instanceof Date) {
      if (val.getUTCHours() === 0 && val.getUTCMinutes() === 0 && val.getUTCSeconds() === 0) {
        return val.toISOString().split('T')[0];
      }
      if (val.getHours() === 0 && val.getMinutes() === 0 && val.getSeconds() === 0) {
        return formatDateOnly(val);
      }
      return val.toISOString();
    }
    if (typeof val === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T00:00:00/.test(val)) {
        return val.split('T')[0];
      }
      if (/^-?\d+\.\d+$/.test(val) && !isNaN(Number(val))) {
        return Number(Number(val).toFixed(4));
      }
      // Normalize ISO timestamps if they represent valid dates
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
        try {
          const d = new Date(val);
          if (!isNaN(d.getTime())) {
            return d.toISOString();
          }
        } catch {
          // ignore
        }
      }
      return val;
    }
    if (typeof val === 'number') {
      return Number(val.toFixed(4));
    }
    if (Array.isArray(val)) {
      return val.map((v) => this.normalizeValue(v));
    }
    if (typeof val === 'object') {
      const sorted: Record<string, any> = {};
      const keys = Object.keys(val).sort();
      for (const k of keys) {
        sorted[k] = this.normalizeValue(val[k]);
      }
      return sorted;
    }
    return val;
  }

  /**
   * Computes a deterministic SHA-256 hash for a single row
   */
  static computeRowHash(row: Record<string, any>, referenceKeys?: string[]): string {
    const rawKeys = referenceKeys && referenceKeys.length > 0 ? referenceKeys : Object.keys(row);
    const sortedKeys = rawKeys
      .filter(
        (k) =>
          !k.startsWith('__') &&
          k !== '_ctid' &&
          k !== 'updated_at' &&
          k !== 'installed_at' &&
          k !== 'synced_at'
      )
      .sort();

    const cleanObj: Record<string, any> = {};

    for (const key of sortedKeys) {
      const val = this.normalizeValue(row[key]);
      if (val !== null && val !== undefined) {
        cleanObj[key] = val;
      }
    }

    const serialized = JSON.stringify(cleanObj);
    return this.sha256(serialized);
  }

  /**
   * Computes a deterministic SHA-256 table checksum over an array of rows
   */
  static computeTableChecksum(rows: Record<string, any>[], referenceKeys?: string[]): string {
    if (!rows || rows.length === 0) {
      return this.sha256('EMPTY_TABLE');
    }

    const rowHashes = rows.map((r) => this.computeRowHash(r, referenceKeys));
    // Sort row hashes to ensure ordering invariance across parallel queries
    rowHashes.sort();

    return this.sha256(rowHashes.join(':'));
  }

  /**
   * Computes checksum over storage buffer
   */
  static computeStorageChecksum(data: Buffer): string {
    return this.sha256(data);
  }
}
