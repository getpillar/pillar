# Encryption Key Rotation Runbook (`ENCRYPTION_KEY` / `CRYPTO_KEY_VERSION`)

Pillar encrypts sensitive tenant integration secrets (`ErpConnection.credentials`, `refreshToken`, `webhookSecret`) at rest using AES-256-GCM via `packages/database/src/crypto.ts`.

## Ciphertext Format

- **Versioned format (current)**: `aes256gcm:<version>:<iv-hex>:<auth-tag-hex>:<ciphertext-hex>` (e.g. `aes256gcm:v2:...`)
- **Legacy unversioned format**: `aes256gcm:<iv-hex>:<auth-tag-hex>:<ciphertext-hex>`

`decryptField()` automatically resolves `<version>` against `CRYPTO_KEY_VERSION` + `ENCRYPTION_KEY` first, and falls back to `ENCRYPTION_KEYS_PREVIOUS` for older or legacy ciphertexts.

## Zero-Downtime Rotation Procedure

1. **Generate a new 256-bit (64-hex-character) key**:
   ```bash
   openssl rand -hex 32
   ```
2. **Stage the previous key & activate the new key version** in your secret manager / root `.env`:
   - Move the outgoing `ENCRYPTION_KEY` into `ENCRYPTION_KEYS_PREVIOUS`:
     ```env
     CRYPTO_KEY_VERSION="v2"
     ENCRYPTION_KEY="<NEW_64_HEX_KEY>"
     ENCRYPTION_KEYS_PREVIOUS="v1:<OLD_64_HEX_KEY>"
     ```
   - If rotating again (`v2` -> `v3`), append the outgoing version:
     `ENCRYPTION_KEYS_PREVIOUS="v1:<V1_KEY>,v2:<V2_KEY>"`.
3. **Deploy / restart API & Worker** so all instances can encrypt with `v2` and decrypt both `v1` and `v2`.
4. **Re-encrypt persisted rows** (`ErpConnection`):
   - Dry-run first to verify count:
     ```bash
     pnpm exec tsx scripts/rotate-encryption-key.ts --dry-run
     ```
   - Execute live rotation:
     ```bash
     pnpm exec tsx scripts/rotate-encryption-key.ts
     ```
5. **Verify zero legacy/old-version rows remain** by re-running `--dry-run` (must report `0` rows needing rotation).
6. **Retire the old key** from `ENCRYPTION_KEYS_PREVIOUS` once all backups/snapshots referencing the old version have aged out per retention policy.
