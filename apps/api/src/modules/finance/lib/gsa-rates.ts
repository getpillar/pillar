export interface GsaRate {
  zipCode: string;
  city: string;
  state: string;
  county: string;
  lodging: number;
  meals: number;
  incidentals: number;
  fiscalYear: number;
}

// Static mock of GSA rates for demonstration purposes.
// In a real application, this might load from a JSON file updated annually
// or make a request to https://api.gsa.gov/travel/perdiem/v2/
const MOCK_GSA_RATES: Record<string, GsaRate> = {
  "10001": {
    zipCode: "10001",
    city: "New York City",
    state: "NY",
    county: "New York",
    lodging: 258.0,
    meals: 74.0,
    incidentals: 5.0,
    fiscalYear: 2026,
  },
  "90001": {
    zipCode: "90001",
    city: "Los Angeles",
    state: "CA",
    county: "Los Angeles",
    lodging: 204.0,
    meals: 69.0,
    incidentals: 5.0,
    fiscalYear: 2026,
  },
  "60601": {
    zipCode: "60601",
    city: "Chicago",
    state: "IL",
    county: "Cook",
    lodging: 212.0,
    meals: 74.0,
    incidentals: 5.0,
    fiscalYear: 2026,
  },
  // Default CONUS rate for unlisted zips
  default: {
    zipCode: "default",
    city: "Standard CONUS",
    state: "",
    county: "",
    lodging: 107.0,
    meals: 59.0,
    incidentals: 5.0,
    fiscalYear: 2026,
  },
};

export async function lookupGsaRate(zipCode: string): Promise<GsaRate> {
  // Simulate network delay for realistic API feel
  await new Promise((resolve) => setTimeout(resolve, 300));

  // Match first 5 digits
  const shortZip = zipCode.substring(0, 5);

  // eslint-disable-next-line security/detect-object-injection
  if (MOCK_GSA_RATES[shortZip]) {
    // eslint-disable-next-line security/detect-object-injection
    return MOCK_GSA_RATES[shortZip];
  }

  // Fallback to standard rate
  return {
    ...MOCK_GSA_RATES["default"],
    zipCode: shortZip,
  };
}
