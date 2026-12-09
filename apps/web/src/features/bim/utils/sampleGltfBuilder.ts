import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

/**
 * Generates a valid binary glTF (.glb) structural bay fixture containing named
 * architectural/MEP elements (concrete slab, columns, beams, core wall, HVAC duct)
 * so engineers and QA can inspect real WebGL meshes without an external CDN asset.
 */
export async function buildSampleStructuralBayGlb(): Promise<ArrayBuffer> {
  const scene = new THREE.Scene();
  scene.name = "Structural_Bay_L1_Sample";

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x52525b,
    roughness: 0.75,
    metalness: 0.1,
    name: "Concrete_CastInPlace",
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xa68b5b,
    roughness: 0.35,
    metalness: 0.7,
    name: "Structural_Steel_A992",
  });
  const mepMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.4,
    metalness: 0.55,
    name: "MEP_Galvanized_Duct",
  });

  // Ground / Level 1 Slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 8), concreteMat);
  slab.name = "Slab_Level_01";
  slab.position.set(0, -0.175, 0);
  scene.add(slab);

  // 4 Structural Columns
  const colGeo = new THREE.BoxGeometry(0.45, 3.8, 0.45);
  const colPositions: Array<[string, number, number]> = [
    ["Column_A1", -4.2, -3.2],
    ["Column_A2", 4.2, -3.2],
    ["Column_B1", -4.2, 3.2],
    ["Column_B2", 4.2, 3.2],
  ];
  for (const [name, x, z] of colPositions) {
    const col = new THREE.Mesh(colGeo, steelMat);
    col.name = name;
    col.position.set(x, 1.9, z);
    scene.add(col);
  }

  // Primary Steel Beams spanning columns
  const beamXGeo = new THREE.BoxGeometry(8.8, 0.4, 0.32);
  for (const [name, z] of [
    ["Beam_North_Grid1", -3.2],
    ["Beam_South_Grid2", 3.2],
  ] as const) {
    const beam = new THREE.Mesh(beamXGeo, steelMat);
    beam.name = name;
    beam.position.set(0, 3.6, z);
    scene.add(beam);
  }

  const beamZGeo = new THREE.BoxGeometry(0.32, 0.4, 6.8);
  for (const [name, x] of [
    ["Girder_West_A", -4.2],
    ["Girder_East_B", 4.2],
  ] as const) {
    const girder = new THREE.Mesh(beamZGeo, steelMat);
    girder.name = name;
    girder.position.set(x, 3.6, 0);
    scene.add(girder);
  }

  // Core shear wall
  const coreWall = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 3.6, 0.35),
    concreteMat,
  );
  coreWall.name = "Core_Shear_Wall_W1";
  coreWall.position.set(-1.2, 1.8, 0);
  scene.add(coreWall);

  // HVAC main duct (deliberately near beam elevation for clash demo)
  const hvacDuct = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 8.6, 16),
    mepMat,
  );
  hvacDuct.name = "HVAC_Supply_Trunk_L1";
  hvacDuct.rotation.z = Math.PI / 2;
  hvacDuct.position.set(0, 3.35, 0.65);
  scene.add(hvacDuct);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      scene,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          reject(new Error("GLTFExporter did not return binary glTF buffer"));
        }
      },
      (error) => reject(error),
      { binary: true },
    );
  });

  // Dispose temporary scene GPU/CPU geometry resources
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
    }
  });
  concreteMat.dispose();
  steelMat.dispose();
  mepMat.dispose();

  return glbBuffer;
}
