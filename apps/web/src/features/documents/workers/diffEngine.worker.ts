/// <reference lib="webworker" />
declare let self: DedicatedWorkerGlobalScope;

export interface DiffWorkerInput {
  pixelsA: Uint8ClampedArray; // ImageData.data from version A
  pixelsB: Uint8ClampedArray; // ImageData.data from version B
  width: number;
  height: number;
  colorThreshold: number; // 0–255
  additionColor: [number, number, number, number]; // RGBA
  deletionColor: [number, number, number, number]; // RGBA
}

export interface DiffWorkerOutput {
  diffPixels: Uint8ClampedArray; // Composite diff image data
  additionPixels: Uint8ClampedArray; // Additions-only overlay
  deletionPixels: Uint8ClampedArray; // Deletions-only overlay
  stats: {
    totalPixels: number;
    changedPixels: number;
    addedPixels: number;
    removedPixels: number;
    changePercent: number; // 0–100
  };
}

self.onmessage = (e: MessageEvent<DiffWorkerInput>) => {
  const {
    pixelsA,
    pixelsB,
    width,
    height,
    colorThreshold,
    additionColor,
    deletionColor,
  } = e.data;
  const len = pixelsA.length;

  const diffPixels = new Uint8ClampedArray(len);
  const additionPixels = new Uint8ClampedArray(len);
  const deletionPixels = new Uint8ClampedArray(len);

  let addedPixels = 0;
  let removedPixels = 0;
  let changedPixels = 0;

  for (let i = 0; i < len; i += 4) {
    const blend = (
      target: Uint8ClampedArray,
      color: [number, number, number, number],
    ) => {
      // eslint-disable-next-line security/detect-object-injection
      target[i] = color[0];
      target[i + 1] = color[1];
      target[i + 2] = color[2];
      target[i + 3] = color[3] * 255;
    };

    // eslint-disable-next-line security/detect-object-injection
    const rA = pixelsA[i],
      gA = pixelsA[i + 1],
      bA = pixelsA[i + 2];
    // eslint-disable-next-line security/detect-object-injection
    const rB = pixelsB[i],
      gB = pixelsB[i + 1],
      bB = pixelsB[i + 2],
      aB = pixelsB[i + 3];

    // Distance in RGB space
    const dist = Math.sqrt(
      Math.pow(rA - rB, 2) + Math.pow(gA - gB, 2) + Math.pow(bA - bB, 2),
    );

    if (dist < colorThreshold) {
      // Unchanged -> keep version B pixels for the composite, transparent for additions/deletions
      // eslint-disable-next-line security/detect-object-injection
      diffPixels[i] = rB;
      diffPixels[i + 1] = gB;
      diffPixels[i + 2] = bB;
      diffPixels[i + 3] = aB;
    } else {
      // Changed
      const isWhiteA = rA + gA + bA > 700; // Background in v1
      const isWhiteB = rB + gB + bB > 700; // Background in v2

      if (isWhiteA && !isWhiteB) {
        // Addition
        addedPixels++;
        blend(diffPixels, additionColor);
        blend(additionPixels, additionColor);
      } else if (!isWhiteA && isWhiteB) {
        // Deletion
        removedPixels++;
        blend(diffPixels, deletionColor);
        blend(deletionPixels, deletionColor);
      } else {
        // Modification -> highlight as addition by default
        changedPixels++;
        blend(diffPixels, additionColor);
        blend(additionPixels, additionColor);
      }
    }
  }

  const totalPixels = width * height;
  const totalChanged = addedPixels + removedPixels + changedPixels;

  self.postMessage({
    diffPixels,
    additionPixels,
    deletionPixels,
    stats: {
      totalPixels,
      changedPixels: totalChanged,
      addedPixels,
      removedPixels,
      changePercent: Number(((totalChanged / totalPixels) * 100).toFixed(2)),
    },
  });
};
