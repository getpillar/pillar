import { useState, useCallback, useRef, useEffect } from "react";
import type {
  DiffWorkerInput,
  DiffWorkerOutput,
} from "@/features/documents/workers/diffEngine.worker";

export function useDiffEngine() {
  const workerRef = useRef<Worker | null>(null);
  const [isComputing, setIsComputing] = useState(false);
  const [diffResult, setDiffResult] = useState<DiffWorkerOutput | null>(null);

  useEffect(() => {
    // Initialize Web Worker
    workerRef.current = new Worker(
      new URL("../workers/diffEngine.worker.ts", import.meta.url),
      { type: "module" },
    );

    workerRef.current.onmessage = (e: MessageEvent<DiffWorkerOutput>) => {
      setDiffResult(e.data);
      setIsComputing(false);
    };

    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const computeDiff = useCallback((input: DiffWorkerInput) => {
    if (!workerRef.current) return;
    setIsComputing(true);
    setDiffResult(null); // Clear previous result
    workerRef.current.postMessage(input);
  }, []);

  return { computeDiff, diffResult, isComputing, stats: diffResult?.stats };
}
