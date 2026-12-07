/**
 * Multi-Tenant Architecture Phase 15: Offline License & Entitlement Service
 * Cryptographically verifies offline academic license tokens without internet phone-home or kill switches.
 */

import crypto from 'crypto';
import { SkillLinkrLicense } from '../types';
import { OfflineLicenseError } from '../errors';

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

export class OfflineLicenseService {
  static computeLicenseChecksum(licenseData: Omit<SkillLinkrLicense, 'signature'>): string {
    const canonical = JSON.stringify({
      licenseId: licenseData.licenseId,
      installationId: licenseData.installationId,
      institutionId: licenseData.institutionId,
      features: licenseData.features,
      issuedAt: licenseData.issuedAt,
      expiresAt: licenseData.expiresAt,
      maxUsers: licenseData.maxUsers,
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  static signLicense(licenseData: Omit<SkillLinkrLicense, 'signature'>, signingKey: any): string {
    const checksum = this.computeLicenseChecksum(licenseData);
    if (isAsymmetricKey(signingKey)) {
      const privKey = resolvePrivateKey(signingKey);
      return crypto.sign(null, Buffer.from(checksum, 'utf-8'), privKey).toString('hex');
    }
    return crypto.createHmac('sha256', signingKey).update(checksum).digest('hex');
  }

  static verifyLicense(
    license: SkillLinkrLicense,
    expectedInstallationId: string,
    verificationKey: any
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!license.licenseId) errors.push('Missing licenseId');
    if (!license.installationId) errors.push('Missing installationId');
    if (!license.institutionId) errors.push('Missing institutionId');
    if (!license.signature) errors.push('Missing cryptographic signature');

    // 1. Installation binding assertion
    if (license.installationId !== expectedInstallationId) {
      errors.push(`License installationId '${license.installationId}' does not match target installation '${expectedInstallationId}'`);
    }

    // 2. Cryptographic signature check
    if (license.signature) {
      const canonicalData = {
        licenseId: license.licenseId,
        installationId: license.installationId,
        institutionId: license.institutionId,
        features: license.features,
        issuedAt: license.issuedAt,
        expiresAt: license.expiresAt,
        maxUsers: license.maxUsers,
      };
      const checksum = this.computeLicenseChecksum(canonicalData);

      let signatureValid = false;
      if (isAsymmetricKey(verificationKey)) {
        try {
          const pubKey = resolvePublicKey(verificationKey);
          signatureValid = crypto.verify(
            null,
            Buffer.from(checksum, 'utf-8'),
            pubKey,
            Buffer.from(license.signature, 'hex')
          );
        } catch {
          signatureValid = false;
        }
      } else {
        const expectedSig = this.signLicense(canonicalData, verificationKey);
        signatureValid = (license.signature === expectedSig);
      }

      if (!signatureValid) {
        errors.push('Cryptographic license signature verification failed: license was tampered with');
      }
    }

    // 3. Expiration check
    if (license.expiresAt) {
      const expTime = new Date(license.expiresAt).getTime();
      if (Date.now() > expTime) {
        errors.push(`License expired on ${license.expiresAt}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  static enforceFeature(license: SkillLinkrLicense, featureName: keyof SkillLinkrLicense['features']): boolean {
    if (!license.features) return false;
    return !!license.features[featureName];
  }

  static assertLicenseCannotBypassRbac(userRole: string, attemptedPrivilege: string): void {
    const privilegedActions = ['SYSTEM_CONFIG', 'MANAGE_TENANT', 'MIGRATE_DATABASE', 'VIEW_ALL_STUDENT_DATA'];
    if (userRole === 'STUDENT' && privilegedActions.includes(attemptedPrivilege)) {
      throw new OfflineLicenseError('License entitlements cannot elevate STUDENT permissions to administrative actions.');
    }
  }
}
