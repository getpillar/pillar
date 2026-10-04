export function formatCurrency(
  amount: number | string | null | undefined,
  currency = "USD",
  locale = "en-US",
  options?: Intl.NumberFormatOptions,
): string {
  const numericAmount = typeof amount === "number" ? amount : Number(amount);
  const safeAmount = Number.isFinite(numericAmount) ? numericAmount : 0;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    ...options,
  }).format(safeAmount);
}

export function formatDate(date: Date | string, locale = "en-US"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function calculateProgress(completed: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((completed / total) * 100);
}

export function formatFileSize(bytes: number | bigint): string {
  const numBytes = typeof bytes === "bigint" ? Number(bytes) : bytes;
  const units = ["B", "KB", "MB", "GB"];
  let unitIndex = 0;
  let size = numBytes;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  // eslint-disable-next-line security/detect-object-injection
  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function debounce<T extends (...args: any[]) => any>(
  fn: T,
  delay: number,
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * A simple in-memory TTL (Time-To-Live) cache.
 * Useful for caching hot database rows (like User profiles or Tenant configurations)
 * to prevent DoS via rapid polling or excessive DB load.
 */
export class TTLCache<T> {
  private readonly store: Map<string, { value: T; expiresAt: number }> =
    new Map();
  private readonly cleanupTimer?: ReturnType<typeof setInterval>;

  /**
   * @param ttlMs Time-to-live for cached items in milliseconds
   */
  constructor(private readonly ttlMs: number) {
    // Periodically clean up expired entries
    const timer = setInterval(() => this.cleanup(), Math.max(60000, ttlMs));
    if (typeof (timer as { unref?: () => void })?.unref === "function") {
      (timer as { unref: () => void }).unref();
    }
    this.cleanupTimer = timer;
  }

  /**
   * Retrieves a value from the cache if it exists and hasn't expired.
   */
  public get(key: string): T | undefined {
    const record = this.store.get(key);
    if (!record) return undefined;

    if (Date.now() > record.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return record.value;
  }

  /**
   * Stores a value in the cache until the TTL expires.
   */
  public set(key: string, value: T): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  /**
   * Explicitly removes a key from the cache.
   */
  public delete(key: string): void {
    this.store.delete(key);
  }

  /**
   * Clears all entries from the cache.
   */
  public clear(): void {
    this.store.clear();
  }

  /**
   * Stops the background cleanup timer to release resources.
   */
  public destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }

  /**
   * Iterates through the map and deletes expired TTL records.
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.store.entries()) {
      if (now > record.expiresAt) {
        this.store.delete(key);
      }
    }
  }
}
