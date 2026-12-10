import crypto from 'node:crypto';

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signMapKitJwt({ teamId, keyId, privateKeyPem }) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      iss: teamId,
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64url(signature)}`;
}

export default async ({ res, error }) => {
  const teamId = process.env.APPLE_TEAM_ID || '';
  const keyId = process.env.APPLE_KEY_ID || '';
  const rawKey = (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

  if (!teamId || !keyId || !rawKey) {
    error('Missing Apple MapKit credentials in function environment variables.');
    return res.json({ token: null, mode: 'demo', message: 'Missing MapKit credentials' }, 500);
  }

  try {
    const token = signMapKitJwt({ teamId, keyId, privateKeyPem: rawKey });
    return res.json({ token, mode: 'live' });
  } catch (err) {
    error(String(err));
    return res.json({ token: null, mode: 'demo', message: 'Failed to sign MapKit JWT' }, 500);
  }
};
