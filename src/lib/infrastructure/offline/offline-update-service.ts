/**
 * Multi-Tenant Architecture Phase 15: Offline Update Service
 * Handles cryptographic verification, pre-update backup enforcement, schema upgrades, and rollback.
 */

import crypto from 'crypto';
import { Client } from 'pg';
import { SkillLinkrUpdateBundle } from '../types';
import { OfflineUpdateVerificationError, InfrastructureConfigurationError } from '../errors';

function isAsymmetricKey(key: any): boolean {
  if (typeof key === 'object' && key !== null && 'type' in key) return true;
  if (typeof key === 'string') {
    return key.includes('BEGIN PRIVATE KEY') || 
           key.includes('BEGIN PUBLIC KEY') || 
           key.includes('BEGIN ED25519') ||
           key.startsWith('302e020100') ||
           key.startsWith('302a300506032b6570');
  }
  return false;
}

function resolvePrivateKey(key: any): crypto.KeyObject {
  if (typeof key === 'object' && key !== null && key.type === 'private') return key;
  if (typeof key === 'string') {
    if (key.includes('BEGIN PRIVATE KEY')) {
      return crypto.createPrivateKey(key);
    }
    try {
      return crypto.createPrivateKey({ key: Buffer.from(key, 'hex'), format: 'der', type: 'pkcs8' });
    } catch {}
  }
  return crypto.createPrivateKey(key);
}

function resolvePublicKey(key: any): crypto.KeyObject {
  if (typeof key === 'object' && key !== null && key.type === 'public') return key;
  if (typeof key === 'string') {
    if (key.includes('BEGIN PUBLIC KEY')) {
      return crypto.createPublicKey(key);
    }
    try {
      return crypto.createPublicKey({ key: Buffer.from(key, 'hex'), format: 'der', type: 'spki' });
    } catch {}
  }
  return crypto.createPublicKey(key);
}

export class OfflineUpdateService {
  static computeBundleChecksum(bundleData: Omit<SkillLinkrUpdateBundle, 'signature'>): string {
    const canonical = JSON.stringify({
      formatVersion: bundleData.formatVersion,
      bundleId: bundleData.bundleId,
      applicationVersion: bundleData.applicationVersion,
      fromVersion: bundleData.fromVersion,
      schemaMigrations: bundleData.schemaMigrations,
      checksums: bundleData.checksums,
      createdAt: bundleData.createdAt,
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  static signBundle(bundleData: Omit<SkillLinkrUpdateBundle, 'signature'>, signingKey: any): string {
    const checksum = this.computeBundleChecksum(bundleData);
    if (isAsymmetricKey(signingKey)) {
      const privKey = resolvePrivateKey(signingKey);
      return crypto.sign(null, Buffer.from(checksum, 'utf-8'), privKey).toString('hex');
    }
    return crypto.createHmac('sha256', signingKey).update(checksum).digest('hex');
  }

  static verifyUpdateBundle(
    bundle: SkillLinkrUpdateBundle,
    verificationKey: any
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!bundle.bundleId) errors.push('Missing bundleId');
    if (!bundle.applicationVersion) errors.push('Missing applicationVersion');
    if (!bundle.fromVersion) errors.push('Missing fromVersion');
    if (!bundle.signature) errors.push('Missing cryptographic signature');

    if (bundle.signature) {
      const canonicalData = {
        formatVersion: bundle.formatVersion,
        bundleId: bundle.bundleId,
        applicationVersion: bundle.applicationVersion,
        fromVersion: bundle.fromVersion,
        schemaMigrations: bundle.schemaMigrations,
        checksums: bundle.checksums,
        createdAt: bundle.createdAt,
      };
      const checksum = this.computeBundleChecksum(canonicalData);

      let signatureValid = false;
      if (isAsymmetricKey(verificationKey)) {
        try {
          const pubKey = resolvePublicKey(verificationKey);
          signatureValid = crypto.verify(
            null,
            Buffer.from(checksum, 'utf-8'),
            pubKey,
            Buffer.from(bundle.signature, 'hex')
          );
        } catch {
          signatureValid = false;
        }
      } else {
        const expectedSig = this.signBundle(canonicalData, verificationKey);
        signatureValid = (bundle.signature === expectedSig);
      }

      if (!signatureValid) {
        errors.push('Cryptographic signature verification failed: bundle was tampered with or signed with an untrusted key');
      }
    }

    // Verify migration checksums
    if (bundle.schemaMigrations) {
      for (const m of bundle.schemaMigrations) {
        const expectedMigrationHash = crypto.createHash('sha256').update(m.sql).digest('hex');
        if (bundle.checksums[m.version] && bundle.checksums[m.version] !== expectedMigrationHash) {
          errors.push(`Migration ${m.version} checksum mismatch`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  static async applyOfflineUpdate(options: {
    bundle: SkillLinkrUpdateBundle;
    verificationKey: string;
    installationId: string;
    currentVersion: string;
    createPreUpdateBackup: () => Promise<string>; // returns backup manifest path/ref
    dbClient: Client;
  }): Promise<{ success: boolean; newVersion: string; backupRef: string }> {
    // 1. Verify bundle integrity & signature
    const verification = this.verifyUpdateBundle(options.bundle, options.verificationKey);
    if (!verification.valid) {
      throw new OfflineUpdateVerificationError(
        `Update bundle verification failed: ${verification.errors.join(', ')}`
      );
    }

    // 2. Reject downgrade or incompatible upgrade path
    if (options.bundle.fromVersion !== options.currentVersion) {
      throw new OfflineUpdateVerificationError(
        `Incompatible upgrade path: Bundle expects fromVersion '${options.bundle.fromVersion}', current version is '${options.currentVersion}'`
      );
    }

    // 3. Mandatory pre-update backup
    let backupRef: string;
    try {
      backupRef = await options.createPreUpdateBackup();
      if (!backupRef) {
        throw new Error('Pre-update backup returned empty reference');
      }
    } catch (err: any) {
      throw new OfflineUpdateVerificationError(
        `Pre-update backup failed: ${err.message}. Offline update aborted for safety.`
      );
    }

    // 4. Apply schema migrations in transaction
    try {
      await options.dbClient.query('BEGIN');

      for (const migration of options.bundle.schemaMigrations) {
        if (migration.sql && migration.sql.trim()) {
          await options.dbClient.query(migration.sql);
        }
      }

      // Update installation records
      await options.dbClient.query(
        'UPDATE public.local_installations SET application_version = $1, updated_at = now() WHERE installation_id = $2',
        [options.bundle.applicationVersion, options.installationId]
      );

      // Log update history
      await options.dbClient.query(
        `INSERT INTO public.local_update_history (bundle_id, from_version, to_version, pre_update_backup_ref, status)
         VALUES ($1, $2, $3, $4, 'APPLIED')`,
        [options.bundle.bundleId, options.bundle.fromVersion, options.bundle.applicationVersion, backupRef]
      );

      await options.dbClient.query('COMMIT');

      return {
        success: true,
        newVersion: options.bundle.applicationVersion,
        backupRef,
      };
    } catch (err: any) {
      await options.dbClient.query('ROLLBACK');
      throw new OfflineUpdateVerificationError(
        `Failed applying schema migrations in update bundle: ${err.message}. System rolled back to prior version.`
      );
    }
  }
}
