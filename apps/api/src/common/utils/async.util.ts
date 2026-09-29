/**
 * Executes an array of items through an asynchronous mapper function with bounded concurrency.
 *
 * Prevents database connection exhaustion, event loop starvation, and memory spikes
 * by ensuring at most `concurrency` promises run in-flight simultaneously.
 *
 * @param items Array of input items to process
 * @param concurrency Maximum number of concurrent async operations allowed (>= 1)
 * @param fn Asynchronous worker function mapping item to result
 * @returns Array of mapped results in the original item index order
 */
export async function pLimitMap<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const boundedConcurrency = Math.max(1, Math.floor(concurrency));
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  const workerCount = Math.min(boundedConcurrency, items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      // eslint-disable-next-line security/detect-object-injection
      const item = items[currentIndex];
      if (item !== undefined) {
        // eslint-disable-next-line security/detect-object-injection
        results[currentIndex] = await fn(item, currentIndex);
      }
    }
  });

  await Promise.all(workers);
  return results;
}
