import { describe, it, expect } from "vitest";
import {
  filterOutputContent,
  filterObjectContent,
  isValidLuhn,
  isValidCreditCard,
  isValidAbaRouting,
} from "../domain/guardrails.js";

describe("Output Content Filtering & PII Detection (Phase 3 Task 3.5)", () => {
  describe("Algorithm Unit Tests", () => {
    it("validates credit card numbers with Luhn mod-10 algorithm and prefix check", () => {
      // Valid test card numbers (standard Luhn test numbers)
      expect(isValidLuhn("4532015112830366")).toBe(true);
      expect(isValidLuhn("4532-0151-1283-0366")).toBe(true);
      expect(isValidLuhn("378282246310005")).toBe(true); // Amex 15 digits
      expect(isValidCreditCard("4532015112830366")).toBe(true);

      // Invalid sequences (e.g. construction PO or random serial numbers)
      expect(isValidLuhn("4532015112830367")).toBe(false); // Fails Luhn
      expect(isValidLuhn("1234567890123456")).toBe(false); // Fails Luhn
      expect(isValidCreditCard("1111222233334444")).toBe(false); // Fails IIN prefix
      expect(isValidLuhn("123")).toBe(false); // Too short
    });

    it("validates US ABA routing numbers with 9-digit weighted checksum", () => {
      // Valid Federal Reserve routing numbers
      expect(isValidAbaRouting("021000021")).toBe(true); // JPMorgan Chase NY
      expect(isValidAbaRouting("121000358")).toBe(true); // Wells Fargo SF

      // Invalid routing numbers
      expect(isValidAbaRouting("123456789")).toBe(false);
      expect(isValidAbaRouting("000000000")).toBe(false);
      expect(isValidAbaRouting("12345")).toBe(false); // Too short
    });
  });

  describe("PII Detection & Redaction", () => {
    it("detects and redacts US Social Security Numbers (SSN)", () => {
      const text =
        "Worker payroll tax ID: 219-45-7890 was submitted for wage compliance.";
      const result = filterOutputContent(text);

      expect(result.hasPii).toBe(true);
      expect(result.detectedTypes).toContain("SSN");
      expect(result.filteredText).toBe(
        "Worker payroll tax ID: [REDACTED_SSN] was submitted for wage compliance.",
      );
    });

    it("detects and redacts valid Credit Cards while sparing construction part numbers", () => {
      const textWithCard =
        "Procurement card charged: 4532-0151-1283-0366 for concrete forms.";
      const cardResult = filterOutputContent(textWithCard);

      expect(cardResult.hasPii).toBe(true);
      expect(cardResult.detectedTypes).toContain("CREDIT_CARD");
      expect(cardResult.filteredText).toContain("[REDACTED_CREDIT_CARD]");

      // Construction serial / part number that fails Luhn must NOT be redacted
      const textWithSerial =
        "Caterpillar excavator hydraulic pump serial: 1111-2222-3333-4444 arrived on site.";
      const serialResult = filterOutputContent(textWithSerial);

      expect(serialResult.hasPii).toBe(false);
      expect(serialResult.filteredText).toBe(textWithSerial);
    });

    it("detects and redacts bank routing numbers with context", () => {
      const text =
        "Wire subcontractor deposit to ABA routing: 021000021 immediately.";
      const result = filterOutputContent(text);

      expect(result.hasPii).toBe(true);
      expect(result.detectedTypes).toContain("BANK_ROUTING_NUMBER");
      expect(result.filteredText).toBe(
        "Wire subcontractor deposit to ABA routing: [REDACTED_BANK_ROUTING] immediately.",
      );
    });

    it("detects and redacts phone numbers in various formats", () => {
      const text1 = "Call superintendent Mike at (555) 234-5678 for access.";
      const res1 = filterOutputContent(text1);
      expect(res1.hasPii).toBe(true);
      expect(res1.detectedTypes).toContain("PHONE_NUMBER");
      expect(res1.filteredText).toBe(
        "Call superintendent Mike at [REDACTED_PHONE] for access.",
      );

      const text2 = "Emergency dispatch hotline: +1-800-555-1212.";
      const res2 = filterOutputContent(text2);
      expect(res2.hasPii).toBe(true);
      expect(res2.filteredText).toBe(
        "Emergency dispatch hotline: [REDACTED_PHONE].",
      );
    });

    it("detects and redacts email addresses", () => {
      const text =
        "Send signed change order to john.doe@buildtrack-contractors.com.";
      const result = filterOutputContent(text);

      expect(result.hasPii).toBe(true);
      expect(result.detectedTypes).toContain("EMAIL");
      expect(result.filteredText).toBe(
        "Send signed change order to [REDACTED_EMAIL].",
      );
    });
  });

  describe("Secrets & Credentials Detection & Redaction", () => {
    it("detects and redacts OpenAI API keys", () => {
      const text =
        "Debug prompt used key sk-proj-1234567890abcdef1234567890abcdef for testing.";
      const result = filterOutputContent(text);

      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toContain("OPENAI_API_KEY");
      expect(result.filteredText).toContain("[REDACTED_API_KEY]");
      expect(result.filteredText).not.toContain("sk-proj-");
    });

    it("detects and redacts Google API keys", () => {
      const text =
        "API credential: AIzaSyD1234567890123456789012345678901 in payload.";
      const result = filterOutputContent(text);

      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toContain("GOOGLE_API_KEY");
      expect(result.filteredText).toContain("[REDACTED_API_KEY]");
    });

    it("detects and redacts AWS access keys", () => {
      const text = "S3 bucket access key: AKIAIOSFODNN7EXAMPLE.";
      const result = filterOutputContent(text);

      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toContain("AWS_ACCESS_KEY");
      expect(result.filteredText).toBe(
        "S3 bucket access key: [REDACTED_API_KEY].",
      );
    });

    it("detects and redacts Bearer JWT tokens", () => {
      const text =
        "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.doNotLeakThisSignatureHeader";
      const result = filterOutputContent(text);

      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toContain("BEARER_TOKEN");
      expect(result.filteredText).toBe("Authorization: [REDACTED_TOKEN]");
    });

    it("detects and redacts RSA private keys", () => {
      const text =
        "Certificate Private Key:\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0Y3y\n-----END RSA PRIVATE KEY-----\nStored in config.";
      const result = filterOutputContent(text);

      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toContain("PRIVATE_KEY");
      expect(result.filteredText).toBe(
        "Certificate Private Key:\n[REDACTED_PRIVATE_KEY]\nStored in config.",
      );
    });
  });

  describe("Strict Mode Enforcement", () => {
    it("throws a Guardrail Output Filter Violation when strict option is enabled", () => {
      const text = "Worker SSN: 219-45-7890.";
      expect(() => {
        filterOutputContent(text, { strict: true });
      }).toThrow(/Guardrail Output Filter Violation: Detected sensitive SSN/);
    });

    it("does not throw in strict mode if text contains no PII or secrets", () => {
      const text =
        "The critical path foundation pour is delayed by 4 days with budget impact of $12,500.";
      expect(() => {
        const res = filterOutputContent(text, { strict: true });
        expect(res.filteredText).toBe(text);
      }).not.toThrow();
    });
  });

  describe("Deep Recursive Object Filtering", () => {
    it("sanitizes nested analysis objects and arrays for Intelligence Cards", () => {
      const analysisPayload = {
        scheduleImpactDays: 14,
        financialImpactAmount: 45000,
        riskCategory: "Subcontractor Default",
        subcontractorDetails: {
          name: "Acme Electrical Corp",
          taxId: "219-45-7890",
          contactEmail: "accounting@acme-electrical.com",
          emergencyPhone: "555-890-1234",
        },
        auditTokens: [
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MX0.signature",
          "Clean string value",
        ],
      };

      const result = filterObjectContent(analysisPayload);

      expect(result.hasPii).toBe(true);
      expect(result.hasSecrets).toBe(true);
      expect(result.detectedTypes).toEqual(
        expect.arrayContaining([
          "SSN",
          "EMAIL",
          "PHONE_NUMBER",
          "BEARER_TOKEN",
        ]),
      );

      // Verify nested sanitization
      expect(result.filteredObj.subcontractorDetails.taxId).toBe(
        "[REDACTED_SSN]",
      );
      expect(result.filteredObj.subcontractorDetails.contactEmail).toBe(
        "[REDACTED_EMAIL]",
      );
      expect(result.filteredObj.subcontractorDetails.emergencyPhone).toBe(
        "[REDACTED_PHONE]",
      );
      expect(result.filteredObj.auditTokens[0]).toBe("[REDACTED_TOKEN]");
      expect(result.filteredObj.auditTokens[1]).toBe("Clean string value");

      // Verify non-string types preserved
      expect(result.filteredObj.scheduleImpactDays).toBe(14);
      expect(result.filteredObj.financialImpactAmount).toBe(45000);
    });
  });

  describe("Preservation of Legitimate Construction Content", () => {
    it("leaves standard project metrics, currency, CPM delays, and specs untouched", () => {
      const constructionReport = `
### Foundation Inspection & Critical Path Report
- **Project**: Metro Hub Transit Center (Phase 2)
- **Variance**: Schedule slip +8 days; EVM CPI: 0.96; SPI: 0.92
- **Budget Cost Impact**: $145,000.00 allocated from contingency pool
- **Specification Code**: CSI MasterFormat 03 30 00 (Cast-in-Place Concrete)
- **Drawing Reference**: Sheet S-102 Rev 4, Gridlines B-4 to E-9
- **Change Order Ref**: CO-2026-089 approved by Owner Representative
      `.trim();

      const result = filterOutputContent(constructionReport);

      expect(result.hasPii).toBe(false);
      expect(result.hasSecrets).toBe(false);
      expect(result.matchCount).toBe(0);
      expect(result.filteredText).toBe(constructionReport);
    });
  });
});
