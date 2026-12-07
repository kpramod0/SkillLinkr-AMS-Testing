import * as jose from 'jose';

export async function getAmsServiceToken(payload: any = { role: 'service', sub: 'ams-service' }) {
    const privKeyStr = process.env.AMS_SERVICE_PRIVATE_KEY;
    if (!privKeyStr) throw new Error('Missing AMS_SERVICE_PRIVATE_KEY');

    const formattedKey = privKeyStr.replace(/\\n/g, '\n');
    const privateKey = await jose.importPKCS8(formattedKey, 'RS256');

    const jwt = await new jose.SignJWT(payload)
        .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
        .setIssuer('skilllinkr-ams-local')
        .setAudience('skilllinkr-main-local')
        .setJti(crypto.randomUUID())
        .setIssuedAt()
        .setExpirationTime('30s')
        .sign(privateKey);

    return jwt;
}

export async function verifyAmsServiceToken(token: string) {
    let pubKeyStr = process.env.AMS_SERVICE_PUBLIC_KEY;
    
    if (!pubKeyStr) {
        const privKeyStr = process.env.AMS_SERVICE_PRIVATE_KEY;
        if (!privKeyStr) throw new Error("Missing AMS_SERVICE_PUBLIC_KEY");
        const formattedPriv = privKeyStr.replace(/\\n/g, '\n');
        const crypto = await import('crypto');
        const privKeyObj = crypto.createPrivateKey(formattedPriv);
        pubKeyStr = crypto.createPublicKey(privKeyObj).export({ type: 'spki', format: 'pem' }) as string;
    }

    const formattedKey = pubKeyStr.replace(/\\n/g, '\n');
    const publicKey = await jose.importSPKI(formattedKey, 'RS256');

    const { payload } = await jose.jwtVerify(token, publicKey, {
        issuer: ['skilllinkr-ams-local', 'skilllinkr-main-local'],
        audience: ['skilllinkr-main-local', 'skilllinkr-ams-local'],
    });
    return payload;
}

