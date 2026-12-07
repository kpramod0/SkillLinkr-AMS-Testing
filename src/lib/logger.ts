/**
 * SkillLinkr AMS Production Structured Logger & Error Sanitizer
 * Automatically redacts sensitive fields, attaches request correlation IDs,
 * and formats structured JSON records in production.
 */

import crypto from 'crypto';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'secret',
  'token',
  'authorization',
  'cookie',
  'key',
  'service_role',
  'service_role_key',
  'jwt_secret',
  'access_key',
  'secret_key',
  'database_url',
]);

/**
 * Recursively redacts sensitive keys from log context objects.
 */
export function redactSensitiveData(obj: any, depth = 0): any {
  if (depth > 8 || obj === null || obj === undefined) return obj;

  if (typeof obj === 'string') {
    if (obj.startsWith('Bearer ') || (obj.startsWith('ey') && obj.split('.').length === 3)) {
      return '[REDACTED_TOKEN]';
    }
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => redactSensitiveData(item, depth + 1));
  }

  if (typeof obj === 'object') {
    const cleaned: Record<string, any> = {};
    for (const [key, val] of Object.entries(obj)) {
      const lower = key.toLowerCase();
      if (typeof val === 'string' && (val.startsWith('Bearer ') || (val.startsWith('ey') && val.split('.').length === 3))) {
        cleaned[key] = '[REDACTED_TOKEN]';
      } else if (SENSITIVE_KEYS.has(lower) || sensitiveMatches(lower)) {
        cleaned[key] = '[REDACTED]';
      } else {
        cleaned[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return cleaned;
  }

  return obj;
}

function sensitiveMatches(key: string): boolean {
  return (
    key.includes('password') ||
    key.includes('secret') ||
    key.includes('token') ||
    key.includes('credential') ||
    key.includes('auth_header')
  );
}

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  correlationId?: string;
  tenantId?: string;
  context?: Record<string, any>;
  error?: {
    code?: string;
    message: string;
    stack?: string;
  };
}

export class Logger {
  private correlationId?: string;
  private tenantId?: string;

  constructor(options: { correlationId?: string; tenantId?: string } = {}) {
    this.correlationId = options.correlationId;
    this.tenantId = options.tenantId;
  }

  static generateCorrelationId(): string {
    return `req_${crypto.randomUUID()}`;
  }

  info(message: string, context?: Record<string, any>): void {
    this.log('INFO', message, context);
  }

  warn(message: string, context?: Record<string, any>): void {
    this.log('WARN', message, context);
  }

  error(message: string, err?: any, context?: Record<string, any>): void {
    const errorDetails = err
      ? {
          code: err.code || 'INTERNAL_ERROR',
          message: err.message || String(err),
          stack: process.env.NODE_ENV !== 'production' ? err.stack : undefined,
        }
      : undefined;

    this.log('ERROR', message, context, errorDetails);
  }

  private log(level: LogLevel, message: string, context?: Record<string, any>, error?: any): void {
    const entry: LogEntry = {
      level,
      message,
      timestamp: new Date().toISOString(),
      correlationId: this.correlationId,
      tenantId: this.tenantId,
      context: context ? redactSensitiveData(context) : undefined,
      error,
    };

    if (process.env.NODE_ENV === 'production') {
      console.log(JSON.stringify(entry));
    } else {
      const prefix = `[${entry.timestamp}] [${level}]${this.correlationId ? ` [${this.correlationId}]` : ''}`;
      if (level === 'ERROR') {
        console.error(`${prefix} ${message}`, entry.context || '', error || '');
      } else if (level === 'WARN') {
        console.warn(`${prefix} ${message}`, entry.context || '');
      } else {
        console.log(`${prefix} ${message}`, entry.context || '');
      }
    }
  }

  static sanitizeClientError(error: any): { error: string; code: string; correlationId?: string } {
    const correlationId = Logger.generateCorrelationId();
    const rawMessage = (error?.message || String(error || '')).toLowerCase();

    const isInternalDb = (
      rawMessage.includes('relation') ||
      rawMessage.includes('column') ||
      rawMessage.includes('syntax error') ||
      rawMessage.includes('password authentication') ||
      rawMessage.includes('pg_') ||
      rawMessage.includes('sqlstate')
    );

    if (isInternalDb && process.env.NODE_ENV === 'production') {
      return {
        error: 'An internal database error occurred. Reference the correlation ID with system support.',
        code: 'INTERNAL_SERVICE_ERROR',
        correlationId,
      };
    }

    return {
      error: error?.message || 'An unexpected error occurred.',
      code: error?.code || 'APPLICATION_ERROR',
      correlationId,
    };
  }
}
