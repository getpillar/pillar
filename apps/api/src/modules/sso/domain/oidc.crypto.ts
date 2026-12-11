import crypto from "node:crypto";
import { isIP } from "node:net";
import { serverConfig } from "@pillar/config";

export interface OidcDiscoveryMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
}

export interface JsonWebKeyItem extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
  kty?: string;
}

export interface VerifiedOidcClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  givenName?: string;
  familyName?: string;
  groups: string[];
  rawClaims: Record<string, unknown>;
}

const PRIVATE_IPV4_PREFIXES = ["10.", "127.", "0.", "169.254.", "192.168."];

function isPrivateOrLoopbackIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (
    normalized === "::1" ||
    normalized === "::" ||
    normalized === "::ffff:127.0.0.1"
  ) {
    return true;
  }
  if (
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:")
  ) {
    return true;
  }
  if (PRIVATE_IPV4_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return true;
  }
  if (normalized.startsWith("172.")) {
    const secondOctet = Number(normalized.split(".")[1]);
    if (secondOctet >= 16 && secondOctet <= 31) {
      return true;
    }
  }
  return false;
}

/**
 * Validates outbound SSO/OIDC endpoint URLs against SSRF and downgrade attacks.
 */
export function assertSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid SSO endpoint URL: ${rawUrl}`);
  }

  const allowHttp = serverConfig.isDev || serverConfig.isTest;
  if (
    parsed.protocol !== "https:" &&
    !(allowHttp && parsed.protocol === "http:")
  ) {
    throw new Error(`Unsafe SSO URL protocol: ${parsed.protocol}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!allowHttp) {
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".local")
    ) {
      throw new Error(
        `Private or loopback SSO hostname is disallowed: ${hostname}`,
      );
    }
    if (isIP(hostname) && isPrivateOrLoopbackIp(hostname)) {
      throw new Error(
        `Private or loopback SSO IP address is disallowed: ${hostname}`,
      );
    }
  }

  return parsed;
}

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

function normalizeIssuerUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function resolveAlgDigestAndOptions(alg: string): {
  digest: string;
  verifyOptions?: {
    dsaEncoding?: "ieee-p1363";
    padding?: number;
    saltLength?: number;
  };
} {
  switch (alg) {
    case "RS256":
      return { digest: "RSA-SHA256" };
    case "RS384":
      return { digest: "RSA-SHA384" };
    case "RS512":
      return { digest: "RSA-SHA512" };
    case "ES256":
      return { digest: "SHA256", verifyOptions: { dsaEncoding: "ieee-p1363" } };
    case "ES384":
      return { digest: "SHA384", verifyOptions: { dsaEncoding: "ieee-p1363" } };
    case "ES512":
      return { digest: "SHA512", verifyOptions: { dsaEncoding: "ieee-p1363" } };
    case "PS256":
      return {
        digest: "RSA-SHA256",
        verifyOptions: {
          padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: 32,
        },
      };
    case "PS384":
      return {
        digest: "RSA-SHA384",
        verifyOptions: {
          padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: 48,
        },
      };
    case "PS512":
      return {
        digest: "RSA-SHA512",
        verifyOptions: {
          padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: 64,
        },
      };
    default:
      throw new Error(`Unsupported or disallowed OIDC JWS algorithm: ${alg}`);
  }
}

export async function discoverOidcMetadata(
  issuerUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<OidcDiscoveryMetadata> {
  const safeIssuer = assertSafeExternalUrl(issuerUrl);
  const discoveryUrl = `${normalizeIssuerUrl(safeIssuer.toString())}/.well-known/openid-configuration`;
  assertSafeExternalUrl(discoveryUrl);

  const response = await fetcher(discoveryUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(
      `OIDC discovery failed (${response.status}) for ${discoveryUrl}`,
    );
  }

  const body = (await response.json()) as Partial<OidcDiscoveryMetadata>;
  if (
    !body.issuer ||
    !body.authorization_endpoint ||
    !body.token_endpoint ||
    !body.jwks_uri
  ) {
    throw new Error("OIDC discovery document missing required endpoints");
  }

  assertSafeExternalUrl(body.authorization_endpoint);
  assertSafeExternalUrl(body.token_endpoint);
  assertSafeExternalUrl(body.jwks_uri);
  if (body.userinfo_endpoint) {
    assertSafeExternalUrl(body.userinfo_endpoint);
  }

  return body as OidcDiscoveryMetadata;
}

export async function fetchJwks(
  jwksUri: string,
  fetcher: typeof fetch = fetch,
): Promise<JsonWebKeyItem[]> {
  assertSafeExternalUrl(jwksUri);
  const response = await fetcher(jwksUri, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch OIDC JWKS (${response.status})`);
  }

  const payload = (await response.json()) as { keys?: unknown };
  if (!Array.isArray(payload.keys)) {
    throw new Error("Invalid OIDC JWKS response: keys must be an array");
  }

  return payload.keys.filter(
    (k): k is JsonWebKeyItem => typeof k === "object" && k !== null,
  );
}

/**
 * Cryptographically verifies an OIDC ID Token (JWS) against the IdP's JWKS keys,
 * enforcing asymmetric algorithm allowlisting, issuer, audience, expiry, and nonce.
 */
export function verifyOidcIdToken(params: {
  idToken: string;
  expectedIssuer: string;
  expectedAudience: string;
  expectedNonce: string;
  jwks: JsonWebKeyItem[];
  clockSkewSeconds?: number;
  nowSeconds?: number;
}): VerifiedOidcClaims {
  const parts = params.idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed OIDC id_token: expected 3 JWS segments");
  }

  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  let header: { alg?: string; kid?: string; typ?: string };
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
  } catch {
    throw new Error("Failed to parse OIDC id_token header or claims");
  }

  if (!header.alg || header.alg.toLowerCase() === "none") {
    throw new Error("Rejected unsigned OIDC id_token (alg=none)");
  }

  const { digest, verifyOptions } = resolveAlgDigestAndOptions(header.alg);

  const candidateKeys = params.jwks.filter(
    (k) => (!k.use || k.use === "sig") && (!header.kid || k.kid === header.kid),
  );

  if (candidateKeys.length === 0) {
    throw new Error(
      `No matching JWKS signing key found for kid=${header.kid ?? "<none>"}`,
    );
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "ascii");
  const signatureBytes = Buffer.from(sigB64, "base64url");

  let signatureValid = false;
  for (const jwk of candidateKeys) {
    try {
      const publicKey = crypto.createPublicKey({
        key: jwk as crypto.JsonWebKey,
        format: "jwk",
      });
      const verified = verifyOptions
        ? crypto.verify(
            digest,
            signingInput,
            { key: publicKey, ...verifyOptions },
            signatureBytes,
          )
        : crypto.verify(digest, signingInput, publicKey, signatureBytes);
      if (verified) {
        signatureValid = true;
        break;
      }
    } catch {
      // Try next matching key if JWKS holds multiple rotated keys
    }
  }

  if (!signatureValid) {
    throw new Error("OIDC id_token JWS signature verification failed");
  }

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const skew = params.clockSkewSeconds ?? 120;

  if (typeof payload.iss !== "string") {
    throw new Error("OIDC id_token missing iss claim");
  }
  if (
    normalizeIssuerUrl(payload.iss) !==
    normalizeIssuerUrl(params.expectedIssuer)
  ) {
    throw new Error(
      `OIDC id_token issuer mismatch: expected ${params.expectedIssuer}`,
    );
  }

  const aud = payload.aud;
  const audValid =
    typeof aud === "string"
      ? aud === params.expectedAudience
      : Array.isArray(aud) && aud.includes(params.expectedAudience);
  if (!audValid) {
    throw new Error("OIDC id_token audience mismatch");
  }

  if (typeof payload.exp !== "number" || payload.exp + skew < now) {
    throw new Error("OIDC id_token has expired");
  }
  if (typeof payload.nbf === "number" && payload.nbf - skew > now) {
    throw new Error("OIDC id_token is not yet valid");
  }

  if (payload.nonce !== params.expectedNonce) {
    throw new Error("OIDC id_token nonce mismatch");
  }

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const rawEmail =
    typeof payload.email === "string"
      ? payload.email
      : typeof payload.preferred_username === "string" &&
          payload.preferred_username.includes("@")
        ? payload.preferred_username
        : "";

  if (!sub || !rawEmail) {
    throw new Error("OIDC id_token missing required sub or email claims");
  }

  const rawGroups = Array.isArray(payload.groups)
    ? payload.groups.filter((g): g is string => typeof g === "string")
    : Array.isArray(payload.roles)
      ? payload.roles.filter((g): g is string => typeof g === "string")
      : [];

  return {
    sub,
    email: rawEmail.trim().toLowerCase(),
    emailVerified: payload.email_verified !== false,
    name: typeof payload.name === "string" ? payload.name.trim() : undefined,
    givenName:
      typeof payload.given_name === "string"
        ? payload.given_name.trim()
        : undefined,
    familyName:
      typeof payload.family_name === "string"
        ? payload.family_name.trim()
        : undefined,
    groups: rawGroups,
    rawClaims: payload,
  };
}
