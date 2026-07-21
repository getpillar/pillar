import crypto from "node:crypto";
import { securityConfig } from "@pillar/config";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const ENCRYPTION_PREFIX = "aes256gcm:";

function getEncryptionKey(): Buffer {
  const keyHex = securityConfig.encryptionKey;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error(
      "ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes) for AES-256",
    );
  }
  return Buffer.from(keyHex, "hex");
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 * Output format: `aes256gcm:<iv-hex>:<auth-tag-hex>:<ciphertext-hex>`
 */
export function encryptField(plainText: string): string {
  if (!plainText) return plainText;

  // If it's already encrypted, do not re-encrypt
  if (plainText.startsWith(ENCRYPTION_PREFIX)) {
    return plainText;
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let cipherText = cipher.update(plainText, "utf8", "hex");
  cipherText += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");

  return `${ENCRYPTION_PREFIX}${iv.toString("hex")}:${authTag}:${cipherText}`;
}

/**
 * Decrypts a ciphertext string using AES-256-GCM.
 * Fallback: if the text does not start with the prefix, it returns it as plaintext.
 */
export function decryptField(cipherTextWithMeta: string): string {
  if (!cipherTextWithMeta) return cipherTextWithMeta;

  if (!cipherTextWithMeta.startsWith(ENCRYPTION_PREFIX)) {
    // Treat as plaintext fallback
    return cipherTextWithMeta;
  }

  const parts = cipherTextWithMeta.slice(ENCRYPTION_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted field format");
  }

  const [ivHex, authTagHex, cipherTextHex] = parts;
  if (!ivHex || !authTagHex || !cipherTextHex) {
    throw new Error("Invalid encrypted field format parts");
  }

  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let plainText = decipher.update(cipherTextHex, "hex", "utf8");
  plainText += decipher.final("utf8");

  return plainText;
}
