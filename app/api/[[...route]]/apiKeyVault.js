/**
 * @file app/api/[[...route]]/apiKeyVault.js
 * @description Shared Edge-safe API key generation, hashing, masking, sandbox detection,
 * encryption vaulting, and in-memory key cache invalidation helpers.
 * Kept separate from developerApiHandler.js so payment webhook handlers can rotate
 * Sandbox keys to Live production keys without circular imports.
 */

const keyCacheInvalidators = new Set();

export function registerApiKeyCacheInvalidator(fn) {
  if (typeof fn === 'function') {
    keyCacheInvalidators.add(fn);
  }
}

export function invalidateApiKeyMemoryCache() {
  for (const fn of keyCacheInvalidators) {
    try {
      fn();
    } catch { }
  }
}

function bufToHex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBuf(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

export function getVaultSecret() {
  return process.env.API_KEY_VAULT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'weave365-vault-edge-secret';
}

export async function encryptSecret(plaintext, secretKey) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoder.encode(secretKey));
  const aesKey = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertextBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoder.encode(plaintext));
  return bufToHex(iv) + ':' + bufToHex(ciphertextBuf);
}

export async function decryptSecret(payload, secretKey) {
  const [ivHex, cipherHex] = (payload || '').split(':');
  if (!ivHex || !cipherHex) throw new Error('Invalid encrypted payload');
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoder.encode(secretKey));
  const aesKey = await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, ['decrypt']);
  const iv = hexToBuf(ivHex);
  const cipherBuf = hexToBuf(cipherHex);
  const decryptedBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBuf);
  return decoder.decode(decryptedBuf);
}

export function generateRawApiKeyServer(isSandbox = false) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `${isSandbox ? 'w365_test_' : 'w365_live_'}${bufToHex(bytes)}`;
}

export async function hashApiKey(rawKey) {
  const encoder = new TextEncoder();
  const data = encoder.encode(rawKey.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function maskApiKeyPrefix(rawKey) {
  return `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
}

export function isSandboxKeyRecord(keyRecord) {
  return keyRecord?.tier === 'free' || String(keyRecord?.key_prefix || '').startsWith('w365_test_');
}

export async function vaultEncryptedApiKey(supabase, userId, keyId, rawKey) {
  const vaultSecret = getVaultSecret();
  const ciphertext = await encryptSecret(rawKey, vaultSecret);

  const { data: prof } = await supabase.from('profiles').select('qualification').eq('id', userId).maybeSingle();
  const currentQual = (prof?.qualification && typeof prof.qualification === 'object') ? prof.qualification : {};
  const existingVault = (currentQual.encrypted_api_keys && typeof currentQual.encrypted_api_keys === 'object')
    ? currentQual.encrypted_api_keys
    : {};

  await supabase.from('profiles').update({
    qualification: {
      ...currentQual,
      encrypted_api_keys: { ...existingVault, [keyId]: ciphertext },
    },
  }).eq('id', userId);

  try {
    await supabase.from('api_keys').update({ encrypted_key: ciphertext }).eq('id', keyId);
  } catch (_) { }

  try {
    await supabase.from('admin_notes').insert([{
      buyer_id: userId,
      note: JSON.stringify({ type: 'encrypted_api_key', keyId, ciphertext, createdAt: new Date().toISOString() }),
    }]);
  } catch (_) { }

  return ciphertext;
}
