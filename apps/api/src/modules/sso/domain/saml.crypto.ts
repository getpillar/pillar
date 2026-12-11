import crypto from "node:crypto";
import zlib from "node:zlib";

export interface XmlAttribute {
  rawName: string;
  prefix: string;
  localName: string;
  value: string;
}

export interface XmlElementNode {
  kind: "element";
  rawName: string;
  prefix: string;
  localName: string;
  namespaceUri: string;
  /** Namespace declarations explicitly present on this element (prefix -> uri; "" for default xmlns). */
  declaredNamespaces: Map<string, string>;
  /** Effective in-scope namespaces inherited + declared at this element. */
  inScopeNamespaces: Map<string, string>;
  /** Non-xmlns attributes declared on this element. */
  attributes: XmlAttribute[];
  children: Array<XmlElementNode | XmlTextNode>;
}

export interface XmlTextNode {
  kind: "text";
  text: string;
}

export interface VerifiedSamlAssertion {
  assertionId: string;
  issuer: string;
  nameId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  groups: string[];
  notBefore?: Date;
  notOnOrAfter?: Date;
}

const XMLDSIG_NS = "http://www.w3.org/2000/09/xmldsig#";
const ENVELOPED_TRANSFORM =
  "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const EXC_C14N_NS = "http://www.w3.org/2001/10/xml-exc-c14n#";

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&amp;/g, "&");
}

function escapeXmlText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#xD;");
}

function escapeXmlAttr(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#x9;")
    .replace(/\n/g, "&#xA;")
    .replace(/\r/g, "&#xD;");
}

function splitQName(qName: string): { prefix: string; localName: string } {
  const colonIdx = qName.indexOf(":");
  if (colonIdx === -1) {
    return { prefix: "", localName: qName };
  }
  return {
    prefix: qName.slice(0, colonIdx),
    localName: qName.slice(colonIdx + 1),
  };
}

/**
 * Parses an XML string into a safe DOM tree. Rejects DTDs, external entities (XXE),
 * mismatched closing tags, and malformed markup.
 */
export function parseSamlXmlStrict(rawXml: string): XmlElementNode {
  const normalizedXml = rawXml.replace(/\r\n?/g, "\n");
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(normalizedXml)) {
    throw new Error(
      "SAML_XXE_REJECTED: XML DOCTYPE/ENTITY declarations are forbidden",
    );
  }

  // Strip XML declaration and XML comments outside CDATA
  let pos = 0;
  const len = normalizedXml.length;

  const stack: XmlElementNode[] = [];
  let root: XmlElementNode | null = null;

  function skipWs(): void {
    while (pos < len && /\s/.test(normalizedXml.charAt(pos))) {
      pos += 1;
    }
  }

  while (pos < len) {
    const ltIdx = normalizedXml.indexOf("<", pos);
    if (ltIdx === -1) {
      const trailing = normalizedXml.slice(pos).trim();
      if (trailing.length > 0 && stack.length === 0) {
        throw new Error("Malformed XML: unexpected trailing text");
      }
      break;
    }

    if (ltIdx > pos) {
      const rawText = normalizedXml.slice(pos, ltIdx);
      const currentParent = stack[stack.length - 1];
      if (currentParent) {
        currentParent.children.push({
          kind: "text",
          text: decodeXmlEntities(rawText),
        });
      } else if (rawText.trim().length > 0) {
        throw new Error("Malformed XML: unexpected text before root element");
      }
    }

    // Processing instruction <?xml ...?>
    if (normalizedXml.startsWith("<?", ltIdx)) {
      const endPi = normalizedXml.indexOf("?>", ltIdx + 2);
      if (endPi === -1) {
        throw new Error("Malformed XML processing instruction");
      }
      pos = endPi + 2;
      continue;
    }

    // Comments <!-- ... -->
    if (normalizedXml.startsWith("<!--", ltIdx)) {
      const endComment = normalizedXml.indexOf("-->", ltIdx + 4);
      if (endComment === -1) {
        throw new Error("Malformed XML comment");
      }
      pos = endComment + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (normalizedXml.startsWith("<![CDATA[", ltIdx)) {
      const endCdata = normalizedXml.indexOf("]]>", ltIdx + 9);
      if (endCdata === -1) {
        throw new Error("Malformed XML CDATA section");
      }
      const cdataText = normalizedXml.slice(ltIdx + 9, endCdata);
      const currentParent = stack[stack.length - 1];
      if (currentParent) {
        currentParent.children.push({ kind: "text", text: cdataText });
      }
      pos = endCdata + 3;
      continue;
    }

    // Closing tag </...>
    if (normalizedXml.startsWith("</", ltIdx)) {
      const gtIdx = normalizedXml.indexOf(">", ltIdx + 2);
      if (gtIdx === -1) {
        throw new Error("Malformed XML closing tag");
      }
      const closeName = normalizedXml.slice(ltIdx + 2, gtIdx).trim();
      const popped = stack.pop();
      if (!popped || popped.rawName !== closeName) {
        throw new Error(
          `Malformed XML: mismatched closing tag </${closeName}>`,
        );
      }
      pos = gtIdx + 1;
      continue;
    }

    // Opening or self-closing tag <tagName ...>
    let cursor = ltIdx + 1;
    while (cursor < len && !/[\s/>]/.test(normalizedXml.charAt(cursor))) {
      cursor += 1;
    }
    const rawName = normalizedXml.slice(ltIdx + 1, cursor);
    if (!rawName) {
      throw new Error("Malformed XML: empty tag name");
    }

    const parent = stack[stack.length - 1];
    const inScopeNamespaces = new Map<string, string>(
      parent ? parent.inScopeNamespaces : [],
    );
    const declaredNamespaces = new Map<string, string>();
    const attributes: XmlAttribute[] = [];

    let selfClosing = false;
    while (cursor < len) {
      while (cursor < len && /\s/.test(normalizedXml.charAt(cursor))) {
        cursor += 1;
      }
      if (normalizedXml.startsWith("/>", cursor)) {
        selfClosing = true;
        cursor += 2;
        break;
      }
      if (normalizedXml.charAt(cursor) === ">") {
        cursor += 1;
        break;
      }

      const eqIdx = normalizedXml.indexOf("=", cursor);
      if (eqIdx === -1) {
        throw new Error(`Malformed XML attribute in <${rawName}>`);
      }
      const attrName = normalizedXml.slice(cursor, eqIdx).trim();
      cursor = eqIdx + 1;
      while (cursor < len && /\s/.test(normalizedXml.charAt(cursor))) {
        cursor += 1;
      }
      const quoteChar = normalizedXml.charAt(cursor);
      if (quoteChar !== '"' && quoteChar !== "'") {
        throw new Error(`Malformed XML attribute quote in <${rawName}>`);
      }
      cursor += 1;
      const closeQuoteIdx = normalizedXml.indexOf(quoteChar, cursor);
      if (closeQuoteIdx === -1) {
        throw new Error(`Unterminated XML attribute value in <${rawName}>`);
      }
      const attrVal = decodeXmlEntities(
        normalizedXml.slice(cursor, closeQuoteIdx),
      );
      cursor = closeQuoteIdx + 1;

      if (attrName === "xmlns") {
        declaredNamespaces.set("", attrVal);
        inScopeNamespaces.set("", attrVal);
      } else if (attrName.startsWith("xmlns:")) {
        const nsPrefix = attrName.slice(6);
        declaredNamespaces.set(nsPrefix, attrVal);
        inScopeNamespaces.set(nsPrefix, attrVal);
      } else {
        const splitAttr = splitQName(attrName);
        attributes.push({
          rawName: attrName,
          prefix: splitAttr.prefix,
          localName: splitAttr.localName,
          value: attrVal,
        });
      }
    }

    const { prefix, localName } = splitQName(rawName);
    const namespaceUri = inScopeNamespaces.get(prefix) ?? "";
    const element: XmlElementNode = {
      kind: "element",
      rawName,
      prefix,
      localName,
      namespaceUri,
      declaredNamespaces,
      inScopeNamespaces,
      attributes,
      children: [],
    };

    if (parent) {
      parent.children.push(element);
    } else if (!root) {
      root = element;
    } else {
      throw new Error("Malformed XML: multiple root elements");
    }

    if (!selfClosing) {
      stack.push(element);
    }
    pos = cursor;
    skipWs();
  }

  if (stack.length !== 0 || !root) {
    throw new Error("Malformed XML: unclosed root or child elements");
  }

  return root;
}

/**
 * Serializes a DOM subtree using Exclusive XML Canonicalization (exc-c14n).
 * Optionally excludes enveloped <ds:Signature> children when verifying a signed target.
 */
export function canonicalizeExclusive(
  node: XmlElementNode,
  options?: {
    excludeSignatureChild?: boolean;
    inclusivePrefixes?: string[];
  },
): string {
  const inclusiveSet = new Set(options?.inclusivePrefixes ?? []);

  function renderElement(
    el: XmlElementNode,
    parentRenderedNs: Map<string, string>,
    isRootCall: boolean,
  ): string {
    const renderedNs = new Map<string, string>(parentRenderedNs);
    const visiblyUtilizedPrefixes = new Set<string>();

    // Element's own prefix (or default "" if unprefixed) is visibly utilized
    visiblyUtilizedPrefixes.add(el.prefix);
    // Attribute prefixes (non-empty) are visibly utilized
    for (const attr of el.attributes) {
      if (attr.prefix) {
        visiblyUtilizedPrefixes.add(attr.prefix);
      }
    }
    // InclusivePrefixes requested by Exc-C14N Transform (e.g. for XSI types)
    for (const inc of inclusiveSet) {
      if (el.inScopeNamespaces.has(inc)) {
        visiblyUtilizedPrefixes.add(inc);
      }
    }

    const nsToEmit: Array<{ key: string; prefix: string; uri: string }> = [];
    for (const pfx of Array.from(visiblyUtilizedPrefixes).sort((a, b) =>
      a.localeCompare(b),
    )) {
      const uri = el.inScopeNamespaces.get(pfx);
      if (uri === undefined) {
        // Unprefixed element with no default xmlns does not emit xmlns="" unless parent had one
        if (
          pfx === "" &&
          parentRenderedNs.has("") &&
          parentRenderedNs.get("") !== ""
        ) {
          nsToEmit.push({ key: "xmlns", prefix: "", uri: "" });
          renderedNs.set("", "");
        }
        continue;
      }
      if (parentRenderedNs.get(pfx) !== uri) {
        nsToEmit.push({
          key: pfx === "" ? "xmlns" : `xmlns:${pfx}`,
          prefix: pfx,
          uri,
        });
        renderedNs.set(pfx, uri);
      }
    }

    // Sort attributes per C14N: (namespaceURI, localName)
    const sortedAttrs = [...el.attributes].sort((a, b) => {
      const nsA = a.prefix ? (el.inScopeNamespaces.get(a.prefix) ?? "") : "";
      const nsB = b.prefix ? (el.inScopeNamespaces.get(b.prefix) ?? "") : "";
      if (nsA !== nsB) return nsA.localeCompare(nsB);
      return a.localName.localeCompare(b.localName);
    });

    let out = `<${el.rawName}`;
    for (const ns of nsToEmit) {
      out += ` ${ns.key}="${escapeXmlAttr(ns.uri)}"`;
    }
    for (const attr of sortedAttrs) {
      out += ` ${attr.rawName}="${escapeXmlAttr(attr.value)}"`;
    }
    out += ">";

    for (const child of el.children) {
      if (child.kind === "text") {
        out += escapeXmlText(child.text);
      } else {
        if (
          isRootCall &&
          options?.excludeSignatureChild &&
          child.localName === "Signature" &&
          (!child.namespaceUri || child.namespaceUri === XMLDSIG_NS)
        ) {
          continue;
        }
        out += renderElement(child, renderedNs, false);
      }
    }

    out += `</${el.rawName}>`;
    return out;
  }

  return renderElement(node, new Map<string, string>(), true);
}

function findElementsByLocalName(
  node: XmlElementNode,
  localName: string,
  namespaceUri?: string,
): XmlElementNode[] {
  const results: XmlElementNode[] = [];
  function walk(cur: XmlElementNode): void {
    if (
      cur.localName === localName &&
      (!namespaceUri || !cur.namespaceUri || cur.namespaceUri === namespaceUri)
    ) {
      results.push(cur);
    }
    for (const child of cur.children) {
      if (child.kind === "element") {
        walk(child);
      }
    }
  }
  walk(node);
  return results;
}

function getElementIdAttribute(el: XmlElementNode): string | undefined {
  for (const attr of el.attributes) {
    if (
      attr.localName === "ID" ||
      attr.localName === "Id" ||
      attr.localName === "id"
    ) {
      return attr.value;
    }
  }
  return undefined;
}

function getTextContent(el: XmlElementNode): string {
  return el.children
    .map((child) =>
      child.kind === "text" ? child.text : getTextContent(child),
    )
    .join("");
}

function findAllElementsWithId(
  root: XmlElementNode,
  targetId: string,
): XmlElementNode[] {
  const matches: XmlElementNode[] = [];
  function walk(cur: XmlElementNode): void {
    if (getElementIdAttribute(cur) === targetId) {
      matches.push(cur);
    }
    for (const child of cur.children) {
      if (child.kind === "element") {
        walk(child);
      }
    }
  }
  walk(root);
  return matches;
}

function mapXmlDigestAlg(
  algorithmUri: string,
): "sha256" | "sha384" | "sha512" | "sha1" {
  if (
    algorithmUri.endsWith("#sha256") ||
    algorithmUri.endsWith("#xmlenc-sha256")
  ) {
    return "sha256";
  }
  if (algorithmUri.endsWith("#sha384")) {
    return "sha384";
  }
  if (algorithmUri.endsWith("#sha512")) {
    return "sha512";
  }
  if (algorithmUri.endsWith("#sha1")) {
    return "sha1";
  }
  throw new Error(`Unsupported XMLDSig DigestMethod: ${algorithmUri}`);
}

function mapXmlSignatureAlg(algorithmUri: string): string {
  if (algorithmUri.endsWith("#rsa-sha256")) return "RSA-SHA256";
  if (algorithmUri.endsWith("#rsa-sha384")) return "RSA-SHA384";
  if (algorithmUri.endsWith("#rsa-sha512")) return "RSA-SHA512";
  if (algorithmUri.endsWith("#ecdsa-sha256")) return "SHA256";
  if (algorithmUri.endsWith("#rsa-sha1")) return "RSA-SHA1";
  throw new Error(`Unsupported XMLDSig SignatureMethod: ${algorithmUri}`);
}

/**
 * Formats a raw base64 X.509 certificate or PEM string as a canonical PEM certificate.
 */
export function normalizeCertificatePem(certOrPem: string): string {
  const stripped = certOrPem
    .replace(/-----BEGIN CERTIFICATE-----/g, "")
    .replace(/-----END CERTIFICATE-----/g, "")
    .replace(/\s+/g, "");
  const wrapped = stripped.match(/.{1,64}/g)?.join("\n") ?? stripped;
  return `-----BEGIN CERTIFICATE-----\n${wrapped}\n-----END CERTIFICATE-----`;
}

export function getCertificateFingerprint(certOrPem: string): string {
  const pem = normalizeCertificatePem(certOrPem);
  const x509 = new crypto.X509Certificate(pem);
  return x509.fingerprint256;
}

/**
 * Verifies a base64-encoded SAML 2.0 XML Response against the tenant's pinned IdP certificate,
 * checking XMLDSig SignatureValue, DigestValue, Exclusive C14N, XSW defenses, XXE prevention,
 * Issuer, AudienceRestriction, and time bounds.
 */
export function verifySamlResponse(params: {
  samlResponseBase64: string;
  idpCertificatePem: string;
  expectedIdpEntityId: string;
  expectedSpEntityId: string;
  clockSkewSeconds?: number;
  now?: Date;
}): VerifiedSamlAssertion {
  const xmlStr = Buffer.from(params.samlResponseBase64, "base64").toString(
    "utf8",
  );
  const root = parseSamlXmlStrict(xmlStr);

  if (root.localName !== "Response") {
    throw new Error(`Unexpected SAML root element: <${root.localName}>`);
  }

  // Verify SAML Status = Success
  const statusCodes = findElementsByLocalName(root, "StatusCode");
  const topStatusCode = statusCodes[0]?.attributes.find(
    (a) => a.localName === "Value",
  )?.value;
  if (
    topStatusCode &&
    topStatusCode !== "urn:oasis:names:tc:SAML:2.0:status:Success"
  ) {
    throw new Error(`SAML IdP returned non-success status: ${topStatusCode}`);
  }

  // Locate direct-child Signatures inside <Response> or direct-child <Assertion>
  const directResponseSig = root.children.find(
    (c): c is XmlElementNode =>
      c.kind === "element" &&
      c.localName === "Signature" &&
      (!c.namespaceUri || c.namespaceUri === XMLDSIG_NS),
  );
  const directAssertions = root.children.filter(
    (c): c is XmlElementNode =>
      c.kind === "element" && c.localName === "Assertion",
  );

  let verifiedAssertion: XmlElementNode | undefined;

  // Prefer signature on direct Assertion if present, else signature on Response
  let signatureEl = directResponseSig;
  let signatureParent: XmlElementNode = root;

  if (!signatureEl) {
    for (const assertion of directAssertions) {
      const sig = assertion.children.find(
        (c): c is XmlElementNode =>
          c.kind === "element" &&
          c.localName === "Signature" &&
          (!c.namespaceUri || c.namespaceUri === XMLDSIG_NS),
      );
      if (sig) {
        signatureEl = sig;
        signatureParent = assertion;
        break;
      }
    }
  }

  if (!signatureEl) {
    throw new Error(
      "SAML_UNSIGNED_REJECTED: SAML Response/Assertion lacks XMLDSig Signature",
    );
  }

  const signedInfo = signatureEl.children.find(
    (c): c is XmlElementNode =>
      c.kind === "element" && c.localName === "SignedInfo",
  );
  const signatureValueEl = signatureEl.children.find(
    (c): c is XmlElementNode =>
      c.kind === "element" && c.localName === "SignatureValue",
  );
  if (!signedInfo || !signatureValueEl) {
    throw new Error(
      "SAML XMLDSig Signature missing SignedInfo or SignatureValue",
    );
  }

  const c14nMethod =
    findElementsByLocalName(
      signedInfo,
      "CanonicalizationMethod",
    )[0]?.attributes.find((a) => a.localName === "Algorithm")?.value ??
    EXC_C14N_NS;
  if (!c14nMethod.startsWith("http://www.w3.org/2001/10/xml-exc-c14n")) {
    throw new Error(
      `Unsupported XMLDSig CanonicalizationMethod: ${c14nMethod}`,
    );
  }

  const sigMethodAlg =
    findElementsByLocalName(signedInfo, "SignatureMethod")[0]?.attributes.find(
      (a) => a.localName === "Algorithm",
    )?.value ?? "";
  const nodeSigAlg = mapXmlSignatureAlg(sigMethodAlg);

  // Enforce Reference URI covers signatureParent strictly (anti-XSW)
  const references = findElementsByLocalName(signedInfo, "Reference");
  if (references.length !== 1) {
    throw new Error(
      "SAML_XSW_DETECTED: Expected exactly one SignedInfo Reference",
    );
  }
  const refEl = references[0]!;
  const refUri =
    refEl.attributes.find((a) => a.localName === "URI")?.value ?? "";

  let targetEl: XmlElementNode;
  if (refUri === "") {
    targetEl = signatureParent;
  } else if (refUri.startsWith("#")) {
    const targetId = refUri.slice(1);
    const matches = findAllElementsWithId(root, targetId);
    if (matches.length !== 1) {
      throw new Error(
        `SAML_XSW_DETECTED: Reference ID #${targetId} matched ${matches.length} elements`,
      );
    }
    targetEl = matches[0]!;
    if (targetEl !== signatureParent) {
      throw new Error(
        "SAML_XSW_DETECTED: SignedInfo Reference does not point to the signed element",
      );
    }
  } else {
    throw new Error(`SAML_XSW_DETECTED: Unsupported Reference URI ${refUri}`);
  }

  // Extract transform hints (inclusive prefixes, enveloped-signature)
  const transformEls = findElementsByLocalName(refEl, "Transform");
  const hasEnveloped =
    transformEls.length === 0 ||
    transformEls.some(
      (t) =>
        t.attributes.find((a) => a.localName === "Algorithm")?.value ===
        ENVELOPED_TRANSFORM,
    );
  const inclusivePrefixList =
    findElementsByLocalName(refEl, "InclusiveNamespaces")[0]
      ?.attributes.find((a) => a.localName === "PrefixList")
      ?.value.split(/\s+/)
      .filter(Boolean) ?? [];

  const digestMethodAlg =
    findElementsByLocalName(refEl, "DigestMethod")[0]?.attributes.find(
      (a) => a.localName === "Algorithm",
    )?.value ?? "";
  const digestAlg = mapXmlDigestAlg(digestMethodAlg);
  const expectedDigestB64 = getTextContent(
    findElementsByLocalName(refEl, "DigestValue")[0] ??
      (() => {
        throw new Error("SAML Reference missing DigestValue");
      })(),
  ).replace(/\s+/g, "");

  const canonicalTargetXml = canonicalizeExclusive(targetEl, {
    excludeSignatureChild: hasEnveloped,
    inclusivePrefixes: inclusivePrefixList,
  });
  const computedDigest = crypto
    .createHash(digestAlg)
    .update(canonicalTargetXml, "utf8")
    .digest();
  const expectedDigest = Buffer.from(expectedDigestB64, "base64");

  if (
    computedDigest.length !== expectedDigest.length ||
    !crypto.timingSafeEqual(computedDigest, expectedDigest)
  ) {
    throw new Error("SAML XMLDSig DigestValue verification failed");
  }

  // Verify SignatureValue against pinned IdP certificate over canonical SignedInfo
  const signedInfoInc =
    findElementsByLocalName(signedInfo, "InclusiveNamespaces")[0]
      ?.attributes.find((a) => a.localName === "PrefixList")
      ?.value.split(/\s+/)
      .filter(Boolean) ?? [];
  const canonicalSignedInfo = canonicalizeExclusive(signedInfo, {
    inclusivePrefixes: signedInfoInc,
  });

  const pem = normalizeCertificatePem(params.idpCertificatePem);
  const x509 = new crypto.X509Certificate(pem);
  const signatureBytes = Buffer.from(
    getTextContent(signatureValueEl).replace(/\s+/g, ""),
    "base64",
  );

  const signatureValid = crypto.verify(
    nodeSigAlg,
    Buffer.from(canonicalSignedInfo, "utf8"),
    x509.publicKey,
    signatureBytes,
  );

  if (!signatureValid) {
    throw new Error("SAML XMLDSig SignatureValue verification failed");
  }

  // Select ONLY the authenticated Assertion inside the signed node
  if (targetEl.localName === "Assertion") {
    verifiedAssertion = targetEl;
  } else {
    const childAssertions = targetEl.children.filter(
      (c): c is XmlElementNode =>
        c.kind === "element" && c.localName === "Assertion",
    );
    if (childAssertions.length !== 1) {
      throw new Error(
        `SAML_XSW_DETECTED: Signed Response contained ${childAssertions.length} assertions`,
      );
    }
    verifiedAssertion = childAssertions[0]!;
  }

  const assertionId = getElementIdAttribute(verifiedAssertion);
  if (!assertionId) {
    throw new Error("SAML Assertion missing ID attribute");
  }

  const assertionIssuerEl = verifiedAssertion.children.find(
    (c): c is XmlElementNode =>
      c.kind === "element" && c.localName === "Issuer",
  );
  const issuer = assertionIssuerEl
    ? getTextContent(assertionIssuerEl).trim()
    : "";
  if (issuer !== params.expectedIdpEntityId.trim()) {
    throw new Error(
      `SAML Issuer mismatch: expected ${params.expectedIdpEntityId}, got ${issuer}`,
    );
  }

  // Verify Conditions time bounds and AudienceRestriction
  const conditionsEl = verifiedAssertion.children.find(
    (c): c is XmlElementNode =>
      c.kind === "element" && c.localName === "Conditions",
  );
  const nowMs = (params.now ?? new Date()).getTime();
  const skewMs = (params.clockSkewSeconds ?? 120) * 1000;

  let notBefore: Date | undefined;
  let notOnOrAfter: Date | undefined;

  if (conditionsEl) {
    const nbAttr = conditionsEl.attributes.find(
      (a) => a.localName === "NotBefore",
    )?.value;
    const noaAttr = conditionsEl.attributes.find(
      (a) => a.localName === "NotOnOrAfter",
    )?.value;
    if (nbAttr) {
      notBefore = new Date(nbAttr);
      if (
        Number.isNaN(notBefore.getTime()) ||
        nowMs + skewMs < notBefore.getTime()
      ) {
        throw new Error("SAML Assertion NotBefore condition not met");
      }
    }
    if (noaAttr) {
      notOnOrAfter = new Date(noaAttr);
      if (
        Number.isNaN(notOnOrAfter.getTime()) ||
        nowMs - skewMs >= notOnOrAfter.getTime()
      ) {
        throw new Error("SAML Assertion has expired (NotOnOrAfter)");
      }
    }

    const audiences = findElementsByLocalName(conditionsEl, "Audience").map(
      (el) => getTextContent(el).trim(),
    );
    if (
      audiences.length > 0 &&
      !audiences.includes(params.expectedSpEntityId)
    ) {
      throw new Error(
        `SAML AudienceRestriction mismatch: expected ${params.expectedSpEntityId}`,
      );
    }
  }

  const nameIdEl = findElementsByLocalName(verifiedAssertion, "NameID")[0];
  const nameId = nameIdEl ? getTextContent(nameIdEl).trim() : "";

  // Extract SAML Attributes
  const attrMap = new Map<string, string[]>();
  for (const attrEl of findElementsByLocalName(
    verifiedAssertion,
    "Attribute",
  )) {
    const attrName = attrEl.attributes
      .find((a) => a.localName === "Name")
      ?.value.toLowerCase();
    if (!attrName) continue;
    const values = findElementsByLocalName(attrEl, "AttributeValue")
      .map((v) => getTextContent(v).trim())
      .filter(Boolean);
    if (values.length > 0) {
      attrMap.set(attrName, values);
    }
  }

  const pickFirstAttr = (candidates: string[]): string | undefined => {
    for (const candidate of candidates) {
      const vals = attrMap.get(candidate.toLowerCase());
      if (vals && vals[0]) return vals[0];
    }
    return undefined;
  };

  const emailCandidate =
    pickFirstAttr([
      "email",
      "mail",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress",
      "urn:oid:0.9.2342.19200300.100.1.3",
    ]) ?? (nameId.includes("@") ? nameId : undefined);

  if (!emailCandidate || !nameId) {
    throw new Error(
      "SAML Assertion missing required NameID or email attribute",
    );
  }

  const groups = [
    ...(attrMap.get("groups") ?? []),
    ...(attrMap.get("group") ?? []),
    ...(attrMap.get(
      "http://schemas.microsoft.com/ws/2008/06/identity/claims/groups",
    ) ?? []),
    ...(attrMap.get("http://schemas.xmlsoap.org/claims/group") ?? []),
  ];

  return {
    assertionId,
    issuer,
    nameId,
    email: emailCandidate.toLowerCase(),
    firstName: pickFirstAttr([
      "firstName",
      "givenName",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname",
    ]),
    lastName: pickFirstAttr([
      "lastName",
      "sn",
      "surname",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname",
    ]),
    displayName: pickFirstAttr([
      "displayName",
      "name",
      "cn",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name",
    ]),
    groups,
    notBefore,
    notOnOrAfter,
  };
}

export function buildSamlSpMetadataXml(params: {
  entityId: string;
  acsUrl: string;
  nameIdFormat: string;
}): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${escapeXmlAttr(params.entityId)}">`,
    `  <md:SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">`,
    `    <md:NameIDFormat>${escapeXmlText(params.nameIdFormat)}</md:NameIDFormat>`,
    `    <md:AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${escapeXmlAttr(params.acsUrl)}" index="0" isDefault="true"/>`,
    `  </md:SPSSODescriptor>`,
    `</md:EntityDescriptor>`,
  ].join("\n");
}

export function buildSamlAuthnRequestUrl(params: {
  ssoUrl: string;
  spEntityId: string;
  acsUrl: string;
  requestId: string;
  relayState: string;
  nameIdFormat: string;
}): string {
  const issueInstant = new Date().toISOString();
  const xml = [
    `<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${escapeXmlAttr(params.requestId)}" Version="2.0" IssueInstant="${escapeXmlAttr(issueInstant)}" Destination="${escapeXmlAttr(params.ssoUrl)}" AssertionConsumerServiceURL="${escapeXmlAttr(params.acsUrl)}" ProtocolBinding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST">`,
    `  <saml:Issuer>${escapeXmlText(params.spEntityId)}</saml:Issuer>`,
    `  <samlp:NameIDPolicy Format="${escapeXmlAttr(params.nameIdFormat)}" AllowCreate="true"/>`,
    `</samlp:AuthnRequest>`,
  ].join("");

  const deflated = zlib
    .deflateRawSync(Buffer.from(xml, "utf8"))
    .toString("base64");
  const targetUrl = new URL(params.ssoUrl);
  targetUrl.searchParams.set("SAMLRequest", deflated);
  targetUrl.searchParams.set("RelayState", params.relayState);
  return targetUrl.toString();
}
