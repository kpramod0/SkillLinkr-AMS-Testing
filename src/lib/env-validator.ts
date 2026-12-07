/**
 * SkillLinkr AMS Production Readiness: Centralized Environment Validator
 * Enforces fail-fast configuration checks, environment variable classification,
 * and prohibits silent secret defaults in production runtime.
 */

export type EnvClassification = 'PUBLIC' | 'SERVER_ONLY' | 'SECRET' | 'OPTIONAL' | 'TEST_ONLY';

export interface EnvVarDefinition {
  key: string;
  classification: EnvClassification;
  requiredInProduction: boolean;
  requiredInAirgap?: boolean;
  isSecret: boolean;
  description: string;
}

export const AMS_ENV_CATALOG: EnvVarDefinition[] = [
  // Public client-facing
  {
    key: 'NEXT_PUBLIC_SUPABASE_URL',
    classification: 'PUBLIC',
    requiredInProduction: true,
    requiredInAirgap: false,
    isSecret: false,
    description: 'Supabase project API gateway endpoint URL for AMS.',
  },
  {
    key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    classification: 'PUBLIC',
    requiredInProduction: true,
    requiredInAirgap: false,
    isSecret: false,
    description: 'Supabase anonymous public API key for browser client.',
  },
  // Server-only secrets
  {
    key: 'SUPABASE_SERVICE_ROLE_KEY',
    classification: 'SECRET',
    requiredInProduction: true,
    requiredInAirgap: false,
    isSecret: true,
    description: 'Administrative Supabase service key for AMS backend operations.',
  },
  {
    key: 'DATABASE_URL',
    classification: 'SECRET',
    requiredInProduction: true,
    requiredInAirgap: true,
    isSecret: true,
    description: 'PostgreSQL connection URI for AMS academic workspace database.',
  },
  {
    key: 'CENTRAL_CONTROL_PLANE_DB_URL',
    classification: 'SECRET',
    requiredInProduction: false,
    requiredInAirgap: false,
    isSecret: true,
    description: 'Direct connection URI to central Multi-Tenant Control Plane database.',
  },
  {
    key: 'SSO_PUBLIC_KEY',
    classification: 'SERVER_ONLY',
    requiredInProduction: false,
    requiredInAirgap: false,
    isSecret: false,
    description: 'PEM-encoded public key for verifying inbound academic SSO tokens.',
  },
  // Storage & Infrastructure
  {
    key: 'STORAGE_ENDPOINT',
    classification: 'SERVER_ONLY',
    requiredInProduction: false,
    requiredInAirgap: true,
    isSecret: false,
    description: 'S3-compatible storage endpoint for BYOC, on-prem, or MinIO.',
  },
  {
    key: 'STORAGE_ACCESS_KEY',
    classification: 'SECRET',
    requiredInProduction: false,
    requiredInAirgap: true,
    isSecret: true,
    description: 'Access key identifier for S3-compatible storage cluster.',
  },
  {
    key: 'STORAGE_SECRET_KEY',
    classification: 'SECRET',
    requiredInProduction: false,
    requiredInAirgap: true,
    isSecret: true,
    description: 'Secret key credential for S3-compatible storage cluster.',
  },
  {
    key: 'STORAGE_BUCKET',
    classification: 'SERVER_ONLY',
    requiredInProduction: false,
    requiredInAirgap: true,
    isSecret: false,
    description: 'Target bucket name for institutional assets.',
  },
  // Upstash Redis (Optional for connected, disabled for air-gapped)
  {
    key: 'UPSTASH_REDIS_REST_URL',
    classification: 'OPTIONAL',
    requiredInProduction: false,
    isSecret: false,
    description: 'Upstash Redis REST endpoint for distributed rate limiting.',
  },
  {
    key: 'UPSTASH_REDIS_REST_TOKEN',
    classification: 'OPTIONAL',
    requiredInProduction: false,
    isSecret: true,
    description: 'Upstash Redis REST token for distributed rate limiting.',
  },
  // Deployment & Networking
  {
    key: 'NODE_ENV',
    classification: 'SERVER_ONLY',
    requiredInProduction: true,
    isSecret: false,
    description: 'Node environment flag (production, staging, development, test).',
  },
  {
    key: 'PORT',
    classification: 'OPTIONAL',
    requiredInProduction: false,
    isSecret: false,
    description: 'Network listening port for HTTP server (default 3001).',
  },
];

export interface ValidationResult {
  valid: boolean;
  environment: string;
  isAirgapped: boolean;
  missingVariables: string[];
  insecureVariables: string[];
  errors: string[];
  summary: {
    totalChecked: number;
    presentCount: number;
    missingCount: number;
  };
}

export class EnvironmentValidationError extends Error {
  readonly code = 'ENVIRONMENT_VALIDATION_FAILED';
  readonly details: string[];

  constructor(message: string, details: string[] = []) {
    super(`${message}: ${details.join('; ')}`);
    this.name = 'EnvironmentValidationError';
    this.details = details;
  }
}

/**
 * Validates the current runtime environment against the catalog and returns detailed status.
 */
export function validateEnvironment(customEnv?: Record<string, string | undefined>): ValidationResult {
  const env = customEnv || process.env;
  const nodeEnv = (env.NODE_ENV || 'development').toLowerCase();
  const isProduction = nodeEnv === 'production';
  const isAirgapped = (env.DEPLOYMENT_MODE === 'AIR_GAPPED' || env.NETWORK_MODE === 'AIR_GAPPED');

  const missingVariables: string[] = [];
  const insecureVariables: string[] = [];
  const errors: string[] = [];
  let presentCount = 0;

  const INSECURE_PATTERNS = [
    'test', 'dummy', 'password', '123456', 'secret', 'changeme', 'placeholder'
  ];

  for (const def of AMS_ENV_CATALOG) {
    const val = env[def.key];
    const isPresent = val !== undefined && val.trim().length > 0;

    if (isPresent) {
      presentCount++;

      // In production, reject obvious placeholder passwords/secrets
      if (isProduction && def.isSecret && !isAirgapped) {
        const lowerVal = val.trim().toLowerCase();
        if (INSECURE_PATTERNS.some(pat => lowerVal === pat || lowerVal.includes(pat))) {
          insecureVariables.push(def.key);
          errors.push(`Secret variable '${def.key}' contains an insecure default/placeholder in production.`);
        }
      }
    } else {
      const isRequired = isAirgapped
        ? Boolean(def.requiredInAirgap)
        : (isProduction ? def.requiredInProduction : false);

      if (isRequired) {
        missingVariables.push(def.key);
        errors.push(`Required environment variable '${def.key}' is missing or empty in ${nodeEnv} mode.`);
      }
    }
  }

  const valid = missingVariables.length === 0 && insecureVariables.length === 0;

  return {
    valid,
    environment: nodeEnv,
    isAirgapped,
    missingVariables,
    insecureVariables,
    errors,
    summary: {
      totalChecked: AMS_ENV_CATALOG.length,
      presentCount,
      missingCount: missingVariables.length,
    },
  };
}

/**
 * Asserts environment validity; throws EnvironmentValidationError if required variables are missing in production.
 */
export function assertValidEnvironment(customEnv?: Record<string, string | undefined>): void {
  const result = validateEnvironment(customEnv);
  if (!result.valid) {
    throw new EnvironmentValidationError('Critical environment validation failed', result.errors);
  }
}
