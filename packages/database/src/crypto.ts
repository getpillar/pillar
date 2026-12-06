import crypto from "node:crypto";
import { securityConfig } from "@pillar/config";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const ENCRYPTION_PREFIX = "aes256gcm:";

function parseKeyHex(keyHex: string | undefined, label: string): Buffer {
  if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error(
      `${label} must be exactly 64 hex characters (32 bytes) for AES-256`,
    );
  }
  return Buffer.from(keyHex, "hex");
}

function getActiveEncryptionKey(): { version: string; key: Buffer } {
  const version = securityConfig.encryptionKeyVersion || "v1";
  const key = parseKeyHex(securityConfig.encryptionKey, "ENCRYPTION_KEY");
  return { version, key };
}

function getKeyForVersion(version: string): Buffer {
  const activeVersion = securityConfig.encryptionKeyVersion || "v1";
  if (version === activeVersion) {
    return parseKeyHex(securityConfig.encryptionKey, "ENCRYPTION_KEY");
  }
  const previousMap = securityConfig.previousEncryptionKeys || {};
  // eslint-disable-next-line security/detect-object-injection
  const previousHex = previousMap[version];
  if (previousHex) {
    return parseKeyHex(previousHex, `ENCRYPTION_KEYS_PREVIOUS[${version}]`);
  }
  throw new Error(
    `No encryption key configured for key version "${version}". Configure ENCRYPTION_KEYS_PREVIOUS="${version}:<64-hex>" to decrypt.`,
  );
}

function decryptWithKey(
  ivHex: string,
  authTagHex: string,
  cipherTextHex: string,
  key: Buffer,
): string {
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let plainText = decipher.update(cipherTextHex, "hex", "utf8");
  plainText += decipher.final("utf8");
  return plainText;
}

/**
 * Returns true if the ciphertext is already encrypted using the active `CRYPTO_KEY_VERSION`.
 */
export function isCurrentKeyVersion(value: string): boolean {
  if (!value || !value.startsWith(ENCRYPTION_PREFIX)) {
    return false;
  }
  const activeVersion = securityConfig.encryptionKeyVersion || "v1";
  return value.startsWith(`${ENCRYPTION_PREFIX}${activeVersion}:`);
}

/**
 * Encrypts a plaintext string using AES-256-GCM with the active key version.
 * Output format: `aes256gcm:<version>:<iv-hex>:<auth-tag-hex>:<ciphertext-hex>`
 */
export function encryptField(plainText: string): string {
  if (!plainText) return plainText;

  // If already encrypted (legacy or versioned), do not double-encrypt.
  // Use rotateEncryptedField() to re-encrypt older versions with the active key.
  if (plainText.startsWith(ENCRYPTION_PREFIX)) {
    return plainText;
  }

  const { version, key } = getActiveEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let cipherText = cipher.update(plainText, "utf8", "hex");
  cipherText += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");

  return `${ENCRYPTION_PREFIX}${version}:${iv.toString("hex")}:${authTag}:${cipherText}`;
}

/**
 * Decrypts a ciphertext string using AES-256-GCM.
 * Supports both versioned (`aes256gcm:<version>:<iv>:<tag>:<ct>`) and
 * legacy unversioned (`aes256gcm:<iv>:<tag>:<ct>`) payloads.
 * Fallback: if the text does not start with the prefix, returns it as plaintext.
 */
export function decryptField(cipherTextWithMeta: string): string {
  if (!cipherTextWithMeta) return cipherTextWithMeta;

  if (!cipherTextWithMeta.startsWith(ENCRYPTION_PREFIX)) {
    // Treat as plaintext fallback
    return cipherTextWithMeta;
  }

  const parts = cipherTextWithMeta.slice(ENCRYPTION_PREFIX.length).split(":");

  // Versioned format: <version>:<iv>:<tag>:<ct>
  if (parts.length === 4) {
    const [version, ivHex, authTagHex, cipherTextHex] = parts;
    if (!version || !ivHex || !authTagHex || !cipherTextHex) {
      throw new Error("Invalid encrypted field format parts");
    }
    const key = getKeyForVersion(version);
    return decryptWithKey(ivHex, authTagHex, cipherTextHex, key);
  }

  // Legacy unversioned format: <iv>:<tag>:<ct>
  if (parts.length === 3) {
    const [ivHex, authTagHex, cipherTextHex] = parts;
    if (!ivHex || !authTagHex || !cipherTextHex) {
      throw new Error("Invalid encrypted field format parts");
    }

    const activeKey = parseKeyHex(
      securityConfig.encryptionKey,
      "ENCRYPTION_KEY",
    );
    try {
      return decryptWithKey(ivHex, authTagHex, cipherTextHex, activeKey);
    } catch (activeErr) {
      const previousMap = securityConfig.previousEncryptionKeys || {};
      for (const [ver, prevHex] of Object.entries(previousMap)) {
        try {
          const prevKey = parseKeyHex(
            prevHex,
            `ENCRYPTION_KEYS_PREVIOUS[${ver}]`,
          );
          return decryptWithKey(ivHex, authTagHex, cipherTextHex, prevKey);
        } catch {
          // Try next historical key
        }
      }
      throw activeErr;
    }
  }

  throw new Error("Invalid encrypted field format");
}

/**
 * Re-encrypts an existing legacy or older-version ciphertext using the active
 * `ENCRYPTION_KEY` and `CRYPTO_KEY_VERSION`. No-ops if already on the current version.
 */
export function rotateEncryptedField(cipherTextWithMeta: string): string {
  if (!cipherTextWithMeta) return cipherTextWithMeta;
  if (isCurrentKeyVersion(cipherTextWithMeta)) {
    return cipherTextWithMeta;
  }
  const plainText = decryptField(cipherTextWithMeta);
  if (!plainText) return plainText;

  const { version, key } = getActiveEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let cipherText = cipher.update(plainText, "utf8", "hex");
  cipherText += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");
  return `${ENCRYPTION_PREFIX}${version}:${iv.toString("hex")}:${authTag}:${cipherText}`;
}
