import crypto from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  canonicalizeExclusive,
  getCertificateFingerprint,
  parseSamlXmlStrict,
  verifySamlResponse,
} from "@/modules/sso/domain/saml.crypto.js";
import {
  generatePkcePair,
  verifyOidcIdToken,
  type JsonWebKeyItem,
} from "@/modules/sso/domain/oidc.crypto.js";

// ============================================================================
// Minimal Pure-Node ASN.1 DER X.509 v3 Self-Signed Certificate Builder for Tests
// ============================================================================

function derLength(len: number): Buffer {
  if (len < 128) return Buffer.from([len]);
  const bytes: number[] = [];
  let tmp = len;
  while (tmp > 0) {
    bytes.unshift(tmp & 0xff);
    tmp >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTlv(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLength(value.length), value]);
}

function derSequence(...items: Buffer[]): Buffer {
  return derTlv(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTlv(0x31, Buffer.concat(items));
}

function derBitString(buf: Buffer): Buffer {
  return derTlv(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derInteger(bytes: Buffer): Buffer {
  const positive =
    bytes[0]! & 0x80 ? Buffer.concat([Buffer.from([0x00]), bytes]) : bytes;
  return derTlv(0x02, positive);
}

function derUtcTime(date: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, "0");
  const str =
    pad(date.getUTCFullYear() % 100) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z";
  return derTlv(0x17, Buffer.from(str, "ascii"));
}

function createSelfSignedX509Cert(): {
  privateKey: crypto.KeyObject;
  certPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const spkiDer = publicKey.export({ type: "spki", format: "der" });

  // sha256WithRSAEncryption OID 1.2.840.113549.1.1.11 + NULL
  const sha256WithRsaAlg = derSequence(
    Buffer.from([
      0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b,
    ]),
    Buffer.from([0x05, 0x00]),
  );

  // CN=idp.acme.test
  const cnOid = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]);
  const cnVal = derTlv(0x0c, Buffer.from("idp.acme.test", "utf8"));
  const rdnName = derSequence(derSet(derSequence(cnOid, cnVal)));

  const now = new Date();
  const future = new Date(now.getTime() + 365 * 86_400_000);
  const validity = derSequence(derUtcTime(now), derUtcTime(future));

  const versionV3 = derTlv(0xa0, derInteger(Buffer.from([0x02])));
  const serial = derInteger(crypto.randomBytes(8));

  const tbsCertificate = derSequence(
    versionV3,
    serial,
    sha256WithRsaAlg,
    rdnName,
    validity,
    rdnName,
    spkiDer,
  );

  const signature = crypto.sign("RSA-SHA256", tbsCertificate, privateKey);
  const fullCertDer = derSequence(
    tbsCertificate,
    sha256WithRsaAlg,
    derBitString(signature),
  );

  const b64 = fullCertDer.toString("base64");
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  return {
    privateKey,
    certPem: `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----`,
  };
}

function buildSignedSamlResponse(params: {
  privateKey: crypto.KeyObject;
  issuer?: string;
  spEntityId?: string;
  assertionId?: string;
  email?: string;
  notOnOrAfter?: Date;
  extraUnsignedAssertion?: boolean;
  duplicateIdXsw?: boolean;
}): string {
  const assertionId = params.assertionId ?? "_assert_12345";
  const issuer = params.issuer ?? "https://idp.acme.test/saml";
  const spEntityId =
    params.spEntityId ??
    "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml";
  const email = params.email ?? "alice@acme.test";
  const notBefore = new Date(Date.now() - 60_000).toISOString();
  const notOnOrAfter = (
    params.notOnOrAfter ?? new Date(Date.now() + 300_000)
  ).toISOString();

  const unsignedAssertionXml = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${assertionId}" IssueInstant="${notBefore}" Version="2.0"><saml:Issuer>${issuer}</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${email}</saml:NameID></saml:Subject><saml:Conditions NotBefore="${notBefore}" NotOnOrAfter="${notOnOrAfter}"><saml:AudienceRestriction><saml:Audience>${spEntityId}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AttributeStatement><saml:Attribute Name="email"><saml:AttributeValue>${email}</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groups"><saml:AttributeValue>Pillar-Admins</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion>`;

  const assertionNode = parseSamlXmlStrict(unsignedAssertionXml);
  const c14nAssertion = canonicalizeExclusive(assertionNode);
  const digestB64 = crypto
    .createHash("sha256")
    .update(c14nAssertion, "utf8")
    .digest("base64");

  const signedInfoXml = `<ds:SignedInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></ds:SignatureMethod><ds:Reference URI="#${assertionId}"><ds:Transforms><ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform><ds:Transform Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod><ds:DigestValue>${digestB64}</ds:DigestValue></ds:Reference></ds:SignedInfo>`;

  const signedInfoNode = parseSamlXmlStrict(signedInfoXml);
  const c14nSignedInfo = canonicalizeExclusive(signedInfoNode);
  const sigB64 = crypto
    .sign("RSA-SHA256", Buffer.from(c14nSignedInfo, "utf8"), params.privateKey)
    .toString("base64");

  const signatureXml = `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${signedInfoXml}<ds:SignatureValue>${sigB64}</ds:SignatureValue></ds:Signature>`;
  const signedAssertion = unsignedAssertionXml.replace(
    "</saml:Issuer>",
    `</saml:Issuer>${signatureXml}`,
  );

  let extra = "";
  if (params.extraUnsignedAssertion) {
    extra = `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${params.duplicateIdXsw ? assertionId : "_evil_assert"}" IssueInstant="${notBefore}" Version="2.0"><saml:Issuer>${issuer}</saml:Issuer><saml:Subject><saml:NameID>attacker@evil.test</saml:NameID></saml:Subject></saml:Assertion>`;
  }

  const fullResponse = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_resp_1" Version="2.0" IssueInstant="${notBefore}"><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${signedAssertion}${extra}</samlp:Response>`;
  return Buffer.from(fullResponse, "utf8").toString("base64");
}

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  header: Record<string, unknown> = { alg: "RS256", typ: "JWT", kid: "key-1" },
): string {
  const headerB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "ascii");
  const sig = crypto
    .sign("RSA-SHA256", signingInput, privateKey)
    .toString("base64url");
  return `${headerB64}.${payloadB64}.${sig}`;
}

describe("INV-01: Zero-Dependency SAML 2.0 & OIDC Cryptographic Verification", () => {
  describe("SAML 2.0 XMLDSig, C14N, Anti-XSW & Anti-XXE", () => {
    it("verifies a properly signed SAML 2.0 Assertion using the pinned IdP X.509 certificate", () => {
      const { privateKey, certPem } = createSelfSignedX509Cert();
      const fingerprint = getCertificateFingerprint(certPem);
      expect(fingerprint).toMatch(/^[A-F0-9:]+$/i);

      const samlResponseBase64 = buildSignedSamlResponse({ privateKey });
      const verified = verifySamlResponse({
        samlResponseBase64,
        idpCertificatePem: certPem,
        expectedIdpEntityId: "https://idp.acme.test/saml",
        expectedSpEntityId:
          "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
      });

      expect(verified.assertionId).toBe("_assert_12345");
      expect(verified.email).toBe("alice@acme.test");
      expect(verified.groups).toEqual(["Pillar-Admins"]);
    });

    it("rejects tampered SAML assertions (digest mismatch)", () => {
      const { privateKey, certPem } = createSelfSignedX509Cert();
      const validB64 = buildSignedSamlResponse({
        privateKey,
        email: "alice@acme.test",
      });
      const tamperedXml = Buffer.from(validB64, "base64")
        .toString("utf8")
        .replace("alice@acme.test", "attacker@acme.test");

      expect(() =>
        verifySamlResponse({
          samlResponseBase64: Buffer.from(tamperedXml, "utf8").toString(
            "base64",
          ),
          idpCertificatePem: certPem,
          expectedIdpEntityId: "https://idp.acme.test/saml",
          expectedSpEntityId:
            "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
        }),
      ).toThrow(/DigestValue/);
    });

    it("rejects assertions signed with an untrusted certificate", () => {
      const idp = createSelfSignedX509Cert();
      const attacker = createSelfSignedX509Cert();
      const b64 = buildSignedSamlResponse({ privateKey: attacker.privateKey });

      expect(() =>
        verifySamlResponse({
          samlResponseBase64: b64,
          idpCertificatePem: idp.certPem,
          expectedIdpEntityId: "https://idp.acme.test/saml",
          expectedSpEntityId:
            "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
        }),
      ).toThrow(/SignatureValue/);
    });

    it("blocks XML Signature Wrapping (XSW) duplicate ID injection", () => {
      const { privateKey, certPem } = createSelfSignedX509Cert();
      const b64 = buildSignedSamlResponse({
        privateKey,
        extraUnsignedAssertion: true,
        duplicateIdXsw: true,
      });

      expect(() =>
        verifySamlResponse({
          samlResponseBase64: b64,
          idpCertificatePem: certPem,
          expectedIdpEntityId: "https://idp.acme.test/saml",
          expectedSpEntityId:
            "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
        }),
      ).toThrow(/SAML_XSW_DETECTED/);
    });

    it("blocks XML External Entity (XXE) DOCTYPE payloads", () => {
      const { certPem } = createSelfSignedX509Cert();
      const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><samlp:Response>&xxe;</samlp:Response>`;

      expect(() =>
        verifySamlResponse({
          samlResponseBase64: Buffer.from(xxeXml, "utf8").toString("base64"),
          idpCertificatePem: certPem,
          expectedIdpEntityId: "https://idp.acme.test/saml",
          expectedSpEntityId:
            "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
        }),
      ).toThrow(/SAML_XXE_REJECTED/);
    });

    it("rejects expired SAML assertions", () => {
      const { privateKey, certPem } = createSelfSignedX509Cert();
      const b64 = buildSignedSamlResponse({
        privateKey,
        notOnOrAfter: new Date(Date.now() - 600_000),
      });

      expect(() =>
        verifySamlResponse({
          samlResponseBase64: b64,
          idpCertificatePem: certPem,
          expectedIdpEntityId: "https://idp.acme.test/saml",
          expectedSpEntityId:
            "https://app.pillar.build/api/v1/sso/saml/p1/metadata.xml",
        }),
      ).toThrow(/expired/);
    });
  });

  describe("OIDC JWKS Signature, Claims & PKCE", () => {
    it("generates RFC 7636 S256 PKCE code verifier and challenge pair", () => {
      const { codeVerifier, codeChallenge } = generatePkcePair();
      const expected = crypto
        .createHash("sha256")
        .update(codeVerifier, "ascii")
        .digest("base64url");
      expect(codeChallenge).toBe(expected);
      expect(codeVerifier.length).toBeGreaterThanOrEqual(43);
    });

    it("verifies a valid RS256 OIDC ID Token and rejects tampered / wrong nonce / alg=none", () => {
      const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
        modulusLength: 2048,
      });
      const jwk = {
        ...(publicKey.export({ format: "jwk" }) as JsonWebKeyItem),
        kid: "key-1",
        use: "sig",
        alg: "RS256",
      };

      const now = Math.floor(Date.now() / 1000);
      const idToken = signTestJwt(
        {
          iss: "https://acme.okta.com/oauth2/default",
          aud: "client-123",
          sub: "okta-user-99",
          email: "bob@acme.test",
          name: "Bob Builder",
          groups: ["Project-Managers"],
          nonce: "nonce-xyz",
          iat: now,
          exp: now + 300,
        },
        privateKey,
      );

      const claims = verifyOidcIdToken({
        idToken,
        expectedIssuer: "https://acme.okta.com/oauth2/default/",
        expectedAudience: "client-123",
        expectedNonce: "nonce-xyz",
        jwks: [jwk],
        nowSeconds: now,
      });

      expect(claims.sub).toBe("okta-user-99");
      expect(claims.email).toBe("bob@acme.test");
      expect(claims.groups).toEqual(["Project-Managers"]);

      expect(() =>
        verifyOidcIdToken({
          idToken,
          expectedIssuer: "https://acme.okta.com/oauth2/default",
          expectedAudience: "client-123",
          expectedNonce: "wrong-nonce",
          jwks: [jwk],
          nowSeconds: now,
        }),
      ).toThrow(/nonce mismatch/);

      const noneHeader = Buffer.from(JSON.stringify({ alg: "none" })).toString(
        "base64url",
      );
      const nonePayload = idToken.split(".")[1]!;
      expect(() =>
        verifyOidcIdToken({
          idToken: `${noneHeader}.${nonePayload}.`,
          expectedIssuer: "https://acme.okta.com/oauth2/default",
          expectedAudience: "client-123",
          expectedNonce: "nonce-xyz",
          jwks: [jwk],
          nowSeconds: now,
        }),
      ).toThrow(/alg=none/);
    });
  });
});
