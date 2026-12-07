/**
 * Multi-Tenant Architecture Phase 11: Complete Database + Storage Provider Abstraction
 * Infrastructure-Neutral Error Hierarchy
 */

export class InfrastructureError extends Error {
  readonly code: string;
  readonly isRetryable: boolean;
  readonly safeMessage: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    options?: { isRetryable?: boolean; safeMessage?: string; details?: Record<string, unknown>; cause?: unknown }
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.isRetryable = options?.isRetryable ?? false;
    this.safeMessage = options?.safeMessage ?? 'An internal infrastructure error occurred.';
    this.details = options?.details;
    if (options?.cause) {
      (this as any).cause = options?.cause;
    }
  }
}

export class DatabaseUnavailableError extends InfrastructureError {
  constructor(message = 'Database service is currently unavailable', details?: Record<string, unknown>) {
    super('DATABASE_UNAVAILABLE', message, {
      isRetryable: true,
      safeMessage: 'Database service is temporarily unavailable. Please retry.',
      details,
    });
  }
}

export class DatabaseQueryError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('DATABASE_QUERY_ERROR', message, {
      isRetryable: false,
      safeMessage: 'A database query operation failed.',
      details,
    });
  }
}

export class UniqueConstraintViolationError extends InfrastructureError {
  constructor(message = 'Unique constraint violation occurred', details?: Record<string, unknown>) {
    super('UNIQUE_VIOLATION', message, {
      isRetryable: false,
      safeMessage: 'A record with these unique attributes already exists.',
      details,
    });
  }
}

export class ForeignKeyViolationError extends InfrastructureError {
  constructor(message = 'Foreign key constraint violation occurred', details?: Record<string, unknown>) {
    super('FOREIGN_KEY_VIOLATION', message, {
      isRetryable: false,
      safeMessage: 'The requested operation references an invalid or missing entity.',
      details,
    });
  }
}

export class StorageUnavailableError extends InfrastructureError {
  constructor(message = 'Storage service is currently unavailable', details?: Record<string, unknown>) {
    super('STORAGE_UNAVAILABLE', message, {
      isRetryable: true,
      safeMessage: 'Storage service is temporarily unavailable. Please retry.',
      details,
    });
  }
}

export class ObjectNotFoundError extends InfrastructureError {
  constructor(key: string, bucket?: string) {
    super('OBJECT_NOT_FOUND', `Storage object not found: ${bucket ? `${bucket}/` : ''}${key}`, {
      isRetryable: false,
      safeMessage: 'The requested storage object was not found.',
      details: { key, bucket },
    });
  }
}

export class InfrastructureConfigurationError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('INVALID_INFRASTRUCTURE_CONFIGURATION', message, {
      isRetryable: false,
      safeMessage: 'Invalid tenant infrastructure configuration.',
      details,
    });
  }
}

export class InfrastructureCapabilityError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('PROVIDER_NOT_IMPLEMENTED', message, {
      isRetryable: false,
      safeMessage: 'The requested infrastructure provider is not supported in this environment.',
      details,
    });
  }
}

export class CrossTenantAccessError extends InfrastructureError {
  constructor(message = 'Cross-tenant access denied', details?: Record<string, unknown>) {
    super('CROSS_TENANT_ACCESS_DENIED', message, {
      isRetryable: false,
      safeMessage: 'Access denied: Operation cross tenant boundary.',
      details,
    });
  }
}

export class TenantMigrationInProgressError extends InfrastructureError {
  constructor(
    message = 'Tenant workspace is temporarily undergoing scheduled maintenance',
    details?: Record<string, unknown>
  ) {
    super('TENANT_MIGRATION_IN_PROGRESS', message, {
      isRetryable: true,
      safeMessage: 'Your university academic workspace is undergoing a scheduled infrastructure upgrade. Viewing remains available; changes are temporarily paused.',
      details,
    });
  }
}

export class MigrationVerificationError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('MIGRATION_VERIFICATION_FAILED', message, {
      isRetryable: false,
      safeMessage: 'Migration target verification failed. Data parity check did not pass.',
      details,
    });
  }
}

export class FeatureUnavailableOfflineError extends InfrastructureError {
  constructor(
    feature: string,
    message = `Feature '${feature}' is unavailable in air-gapped deployment mode.`,
    details?: Record<string, unknown>
  ) {
    super('FEATURE_UNAVAILABLE_OFFLINE', message, {
      isRetryable: false,
      safeMessage: 'This feature is only available in connected environments.',
      details: { feature, ...details },
    });
  }
}

export class OfflineLicenseError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('OFFLINE_LICENSE_INVALID', message, {
      isRetryable: false,
      safeMessage: 'Offline license validation failed.',
      details,
    });
  }
}

export class OfflineUpdateVerificationError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('UPDATE_VERIFICATION_FAILED', message, {
      isRetryable: false,
      safeMessage: 'Offline update package failed cryptographic verification or schema compatibility check.',
      details,
    });
  }
}

export class LocalAuthError extends InfrastructureError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('LOCAL_AUTH_FAILED', message, {
      isRetryable: false,
      safeMessage: 'Local authentication failed.',
      details,
    });
  }
}

/**
 * Classifies an unknown error as retryable or non-retryable
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof InfrastructureError) {
    return error.isRetryable;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as any).code);
    // Transient network/connection error codes
    const retryableCodes = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', '57P01', '08006', '08001'];
    return retryableCodes.includes(code);
  }
  return false;
}
