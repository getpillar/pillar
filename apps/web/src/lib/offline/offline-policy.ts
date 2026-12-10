export const OFFLINE_ACTION_REQUIRED_MESSAGE =
  "Offline: action requires live connection";

export const OFFLINE_BLOCKED_EVENT = "pillar:offline-action-blocked";

export type OfflineAllowedMethod = "POST" | "PATCH" | "PUT";

interface OfflineAllowlistRule {
  methods: readonly OfflineAllowedMethod[];
  segments: readonly string[];
  prefix?: boolean;
}

export interface OfflineBlockedActionDetail {
  method: string;
  url: string;
  normalizedPath: string;
  message: string;
  timestamp: number;
}

/**
 * Error thrown when a non-allowlisted mutating API call is attempted while offline.
 * Surfaces a consistent user-facing error instead of queuing or faking 200 OK.
 */
export class OfflineMutationBlockedError extends Error {
  readonly code = "OFFLINE_ACTION_BLOCKED" as const;
  readonly offlineBlocked = true as const;
  readonly method: string;
  readonly url: string;
  readonly config?: unknown;
  readonly originalError?: unknown;

  constructor(
    method: string,
    url: string,
    config?: unknown,
    originalError?: unknown,
  ) {
    super(OFFLINE_ACTION_REQUIRED_MESSAGE);
    this.name = "OfflineMutationBlockedError";
    this.method = method;
    this.url = url;
    this.config = config;
    this.originalError = originalError;
  }
}

export function isOfflineBlockedError(
  error: unknown,
): error is OfflineMutationBlockedError {
  if (error instanceof OfflineMutationBlockedError) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { code?: unknown; offlineBlocked?: unknown };
  return (
    candidate.code === "OFFLINE_ACTION_BLOCKED" ||
    candidate.offlineBlocked === true
  );
}

/**
 * Normalizes a request URL or path (stripping origin, `/api/vN` prefix, query,
 * hash, and trailing slashes) into lowercase form for policy matching.
 */
export function normalizeOfflineApiPath(rawUrl?: string): string {
  if (!rawUrl) return "";

  let pathname = rawUrl.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      pathname = pathname.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/, "");
    }
  }

  pathname = pathname.split(/[?#]/)[0] || "";
  if (!pathname.startsWith("/")) {
    pathname = `/${pathname}`;
  }
  pathname = pathname.replace(/\/{2,}/g, "/");
  pathname = pathname.replace(/^\/api\/v\d+(?=\/|$)/i, "");
  if (!pathname.startsWith("/")) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }

  return pathname.toLowerCase();
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutatingHttpMethod(method?: string): boolean {
  return MUTATING_METHODS.has((method || "").toUpperCase());
}

/**
 * Explicit allowlist of idempotent field-ops endpoints permitted to queue
 * in IndexedDB during offline intervals. Financial, auth, RBAC/members,
 * billing, procurement, change-order, approval, and DELETE routes are
 * excluded by design and fail fast.
 */
const OFFLINE_FIELD_OPS_ALLOWLIST: readonly OfflineAllowlistRule[] = [
  // Daily field reports (creation & field updates; excludes executive-summary & sign-off)
  { methods: ["POST"], segments: ["daily-reports"] },
  { methods: ["PATCH", "PUT"], segments: ["daily-reports", ":id"] },

  // Site photos & field photo annotations
  { methods: ["POST"], segments: ["photos"] },
  { methods: ["POST"], segments: ["photos", "upload"] },
  { methods: ["POST"], segments: ["projects", ":projectId", "photos"] },
  { methods: ["PATCH", "PUT"], segments: ["photos", ":id"] },

  // Field-ops module prefix routes
  { methods: ["POST", "PATCH", "PUT"], segments: ["field-ops"], prefix: true },

  // Inspections & Punch List
  { methods: ["POST"], segments: ["inspections"] },
  { methods: ["POST"], segments: ["inspections", "from-template"] },
  { methods: ["POST"], segments: ["inspections", ":id", "complete"] },
  { methods: ["POST"], segments: ["inspections", ":id", "reinspection"] },
  { methods: ["PATCH", "PUT"], segments: ["inspections", ":id"] },
  { methods: ["POST"], segments: ["punch-list"] },
  { methods: ["POST"], segments: ["punch-list", ":id", "resolve"] },
  { methods: ["POST"], segments: ["punch-list", ":id", "verify"] },
  { methods: ["PATCH", "PUT"], segments: ["punch-list", ":id"] },

  // Safety incidents, checklists, FIP checklists, and toolbox talks
  { methods: ["POST"], segments: ["safety-incidents"] },
  { methods: ["POST"], segments: ["safety-incidents", ":id", "investigate"] },
  { methods: ["POST"], segments: ["safety-incidents", ":id", "resolve"] },
  { methods: ["PATCH", "PUT"], segments: ["safety-incidents", ":id"] },
  { methods: ["POST"], segments: ["safety-checklists"] },
  { methods: ["POST"], segments: ["safety-checklists", ":id", "complete"] },
  { methods: ["PATCH", "PUT"], segments: ["safety-checklists", ":id"] },
  {
    methods: ["PATCH", "PUT"],
    segments: ["safety-checklists", ":id", "items", ":itemId"],
  },
  { methods: ["POST"], segments: ["fip-checklists"] },
  { methods: ["POST"], segments: ["fip-checklists", ":id", "complete"] },
  { methods: ["PATCH", "PUT"], segments: ["fip-checklists", ":id"] },
  {
    methods: ["PATCH", "PUT"],
    segments: ["fip-checklists", ":id", "items", ":itemId"],
  },
  { methods: ["POST"], segments: ["tool-box-talks"] },
  {
    methods: ["POST"],
    segments: ["tool-box-talks", "from-template", ":topic"],
  },
  { methods: ["POST"], segments: ["tool-box-talks", ":id", "start"] },
  { methods: ["POST"], segments: ["tool-box-talks", ":id", "complete"] },
  { methods: ["POST"], segments: ["tool-box-talks", ":id", "attendees"] },
  {
    methods: ["POST"],
    segments: ["tool-box-talks", ":id", "attendees", "bulk"],
  },
  { methods: ["PATCH", "PUT"], segments: ["tool-box-talks", ":id"] },

  // Field logistics, concrete pours, utility locates, waste, weather, resource & tool crib
  { methods: ["POST"], segments: ["concrete-pours"] },
  {
    methods: ["POST"],
    segments: ["projects", ":projectId", "concrete-pours"],
  },
  { methods: ["PATCH", "PUT"], segments: ["concrete-pours", ":id"] },
  { methods: ["POST"], segments: ["utility-locates"] },
  { methods: ["PATCH", "PUT"], segments: ["utility-locates", ":id"] },
  { methods: ["POST"], segments: ["site-logistics"] },
  { methods: ["PATCH", "PUT"], segments: ["site-logistics", ":id"] },
  { methods: ["POST"], segments: ["waste-management"] },
  { methods: ["PATCH", "PUT"], segments: ["waste-management", ":id"] },
  { methods: ["POST"], segments: ["weather-delays"] },
  { methods: ["PATCH", "PUT"], segments: ["weather-delays", ":id"] },
  { methods: ["POST"], segments: ["resource-bookings"] },
  { methods: ["PATCH", "PUT"], segments: ["resource-bookings", ":id"] },
  { methods: ["POST"], segments: ["tool-crib"] },
  { methods: ["POST"], segments: ["tool-crib", ":id", "checkout"] },
  { methods: ["POST"], segments: ["tool-crib", ":id", "return"] },
  { methods: ["PATCH", "PUT"], segments: ["tool-crib", ":id"] },

  // Task field progress & field updates (excludes bulk-import & baselines)
  { methods: ["POST"], segments: ["tasks"] },
  { methods: ["POST"], segments: ["tasks", ":id", "complete"] },
  { methods: ["PATCH", "PUT"], segments: ["tasks", ":id"] },
  { methods: ["PATCH", "PUT"], segments: ["tasks", ":id", "progress"] },

  // Field crew timecards
  { methods: ["POST"], segments: ["timecards"] },
  { methods: ["POST"], segments: ["timecards", "clock-in"] },
  { methods: ["POST"], segments: ["timecards", "clock-out", ":entryId"] },
  { methods: ["PATCH", "PUT"], segments: ["timecards", ":id"] },
  {
    methods: ["PATCH", "PUT"],
    segments: ["timecards", "clock-out", ":entryId"],
  },
];

function matchesPathRule(
  pathSegments: string[],
  rule: OfflineAllowlistRule,
): boolean {
  if (rule.prefix) {
    if (pathSegments.length < rule.segments.length) return false;
  } else if (pathSegments.length !== rule.segments.length) {
    return false;
  }

  return rule.segments.every((expected, idx) => {
    const actual = pathSegments[idx];
    if (!actual) return false;
    return expected.startsWith(":") ? true : actual === expected;
  });
}

/**
 * Returns true strictly for allowlisted field-ops mutating requests that are
 * safe to queue offline. Any financial, auth, RBAC, member, billing,
 * procurement, approval, AI, or DELETE mutation returns false.
 */
export function isOfflineQueueableRequest(
  method?: string,
  url?: string,
): boolean {
  const upperMethod = (method || "").toUpperCase();
  if (
    upperMethod !== "POST" &&
    upperMethod !== "PATCH" &&
    upperMethod !== "PUT"
  ) {
    return false;
  }

  const normalizedPath = normalizeOfflineApiPath(url);
  if (!normalizedPath) {
    return false;
  }

  const segments = normalizedPath.split("/").filter(Boolean);
  if (segments.length === 0) {
    return false;
  }

  return OFFLINE_FIELD_OPS_ALLOWLIST.some(
    (rule) =>
      rule.methods.includes(upperMethod) && matchesPathRule(segments, rule),
  );
}

type OfflineBlockedListener = (detail: OfflineBlockedActionDetail) => void;
const blockedListeners = new Set<OfflineBlockedListener>();

export function addOfflineBlockedListener(
  listener: OfflineBlockedListener,
): () => void {
  blockedListeners.add(listener);
  return () => {
    blockedListeners.delete(listener);
  };
}

export function notifyOfflineActionBlocked(params: {
  method: string;
  url: string;
  message?: string;
}): void {
  const detail: OfflineBlockedActionDetail = {
    method: (params.method || "").toUpperCase(),
    url: params.url || "",
    normalizedPath: normalizeOfflineApiPath(params.url),
    message: params.message || OFFLINE_ACTION_REQUIRED_MESSAGE,
    timestamp: Date.now(),
  };

  blockedListeners.forEach((listener) => {
    try {
      listener(detail);
    } catch (err) {
      console.error("[Offline Policy] Error in blocked-action listener:", err);
    }
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OFFLINE_BLOCKED_EVENT, { detail }));
  }
}
