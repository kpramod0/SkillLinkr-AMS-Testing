import * as jose from 'jose';
import { adminPool } from '@/lib/keycloak-pg';

const EXPECTED_ISSUER = process.env.EXPECTED_ISSUER || 'skilllinkr-main-local';
const EXPECTED_AUDIENCE = process.env.EXPECTED_AUDIENCE || 'skilllinkr-ams-local';

let amsPublicKeyStr = process.env.AMS_API_PUBLIC_KEY || '';
if (amsPublicKeyStr) amsPublicKeyStr = amsPublicKeyStr.replace(/\\n/g, '\n');
if (!amsPublicKeyStr) {
  try {
    const fs = require('fs');
    const path = require('path');
    const candidates = [
      'public_key.pem',
      path.resolve(process.cwd(), 'public_key.pem'),
      ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        amsPublicKeyStr = fs.readFileSync(c, 'utf8');
        break;
      }
    }
    if (!amsPublicKeyStr) {
      console.error("No public key found.");
    }
  } catch (e) {
    console.error("No public key found.", e);
  }
}

export async function verifyMainServiceAssertion(authHeader: string | null): Promise<any> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or invalid Authorization header format.');
  }

  const token = authHeader.split(' ')[1];
  if (!amsPublicKeyStr) {
    throw new Error('Server configuration error: missing public key.');
  }

  const publicKey = await jose.importSPKI(amsPublicKeyStr, 'RS256');

  try {
    const { payload } = await jose.jwtVerify(token, publicKey, {
      issuer: EXPECTED_ISSUER,
      audience: EXPECTED_AUDIENCE,
      algorithms: ['RS256'],
      maxTokenAge: '60s',
    });

    if (!payload.exp || !payload.iat) {
      throw new Error("Token must have both exp and iat claims.");
    }
    const lifetime = payload.exp - payload.iat;
    if (lifetime > 60) {
      throw new Error("Token expiry exceeds maximum permitted lifetime.");
    }
    if (!payload.sub) {
      throw new Error('Token is missing sub claim.');
    }
    if (!payload.jti) {
      throw new Error('Token is missing jti claim.');
    }

    const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    if (!uuidRegex.test(payload.sub)) {
      throw new Error('Token sub is not a valid UUID.');
    }

    return payload;
  } catch (e: any) {
    console.error(`Token verification failed: ${e.message}`);
    throw new Error(`Token verification failed: ${e.message}`);
  }
}

export async function resolveExternalActor(mainAuthUserId: string) {
  const r = await adminPool.query(
    `SELECT * FROM external_users WHERE main_auth_user_id = $1 AND source_system = 'skilllinkr-main' LIMIT 1`,
    [mainAuthUserId]
  );
  const user = r.rows[0];
  if (!user) {
    throw new Error('External user resolution failed or user not found.');
  }
  return {
    externalUserId: user.id,
    mainAuthUserId: user.main_auth_user_id,
    institutionId: user.institution_id,
    userType: user.user_type,
    status: user.status || 'active',
  };
}
