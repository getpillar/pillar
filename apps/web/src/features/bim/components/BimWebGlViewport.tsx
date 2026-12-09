import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AlertTriangle, Box, Loader2 } from "lucide-react";
import type { BimClash, BimModel } from "@pillar/shared";
import { bimApi } from "@/lib/api/bim.api";

export interface BimInspectedElement {
  uuid: string;
  name: string;
  materialName: string;
  vertexCount: number;
  triangleCount: number;
  dimensions: { x: number; y: number; z: number };
}

export interface BimLayerVisibility {
  model: boolean;
  grid: boolean;
  axes: boolean;
  clashes: boolean;
}

interface BimWebGlViewportProps {
  model: (BimModel & { clashes?: BimClash[] }) | undefined;
  localBufferOverride?: ArrayBuffer | null;
  layers: BimLayerVisibility;
  wireframe: boolean;
  placeClashMode: boolean;
  focusTarget: { x: number; y: number; z: number; key: number } | null;
  resetCameraKey: number;
  selectedElementUuid: string | null;
  onSelectElement: (element: BimInspectedElement | null) => void;
  onNodesDiscovered: (nodes: BimInspectedElement[]) => void;
  onPickCoordinate: (coords: { x: number; y: number; z: number }) => void;
  onSelectClash: (clashId: string) => void;
}

function getModelFormat(fileUrl?: string): "glb" | "gltf" | "ifc" | "other" {
  if (!fileUrl) return "other";
  const cleanUrl = fileUrl.split("?")[0]?.toLowerCase() ?? "";
  if (cleanUrl.endsWith(".glb")) return "glb";
  if (cleanUrl.endsWith(".gltf")) return "gltf";
  if (cleanUrl.endsWith(".ifc")) return "ifc";
  return "other";
}

function isManagedStorageUrl(fileUrl: string): boolean {
  return (
    fileUrl.startsWith("storage://") ||
    fileUrl.includes("/api/v1/storage/local/") ||
    fileUrl.includes("X-Amz-Signature")
  );
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        mat?.dispose();
      }
    }
  });
}

function extractMeshInfo(mesh: THREE.Mesh): BimInspectedElement {
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute("position");
  const vertexCount = posAttr ? posAttr.count : 0;
  const triangleCount = geo.index
    ? Math.floor(geo.index.count / 3)
    : Math.floor(vertexCount / 3);

  const box = new THREE.Box3().setFromObject(mesh);
  const size = new THREE.Vector3();
  box.getSize(size);

  const firstMat = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;

  return {
    uuid: mesh.uuid,
    name: mesh.name || "Unnamed Element",
    materialName: firstMat?.name || firstMat?.type || "StandardMaterial",
    vertexCount,
    triangleCount,
    dimensions: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
  };
}

export const BimWebGlViewport = ({
  model,
  localBufferOverride,
  layers,
  wireframe,
  placeClashMode,
  focusTarget,
  resetCameraKey,
  selectedElementUuid,
  onSelectElement,
  onNodesDiscovered,
  onPickCoordinate,
  onSelectClash,
}: BimWebGlViewportProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const clashGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const originalEmissiveRef = useRef<Map<string, THREE.Color>>(new Map());
  const defaultCameraRef = useRef<{
    position: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    position: new THREE.Vector3(11, 8, 12),
    target: new THREE.Vector3(0, 1.5, 0),
  });

  // Latest callbacks in refs to avoid re-creating the WebGL context on prop identity changes
  const callbacksRef = useRef({
    onSelectElement,
    onNodesDiscovered,
    onPickCoordinate,
    onSelectClash,
  });
  callbacksRef.current = {
    onSelectElement,
    onNodesDiscovered,
    onPickCoordinate,
    onSelectClash,
  };
  const placeClashModeRef = useRef(placeClashMode);
  placeClashModeRef.current = placeClashMode;

  const [webglError, setWebglError] = useState<string | null>(null);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [rendererStatus, setRendererStatus] = useState<string>(
    "Initializing WebGL...",
  );

  // 1. Initialize Three.js WebGLRenderer, Scene, Camera, OrbitControls once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(
        "WebGL rendering context could not be initialized in this browser.",
      );
      setRendererStatus("WebGL Unavailable");
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("data-testid", "bim-webgl-canvas");
    renderer.domElement.className = "block w-full h-full outline-none";
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0b0c);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.copy(defaultCameraRef.current.position);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.copy(defaultCameraRef.current.target);
    controls.update();
    controlsRef.current = controls;

    // Three-point architectural lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
    keyLight.position.set(12, 20, 14);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    fillLight.position.set(-14, 10, -10);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(30, 30, 0xa68b5b, 0x262626);
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(3);
    scene.add(axes);
    axesRef.current = axes;

    const modelGroup = new THREE.Group();
    modelGroup.name = "LoadedBimModel";
    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    const clashGroup = new THREE.Group();
    clashGroup.name = "ClashMarkers";
    scene.add(clashGroup);
    clashGroupRef.current = clashGroup;

    setRendererStatus("Three.js WebGL2 Ready");

    // Pointer interaction for raycasting meshes/clashes/coordinate picking
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y,
      );
      if (moved > 5) return; // Ignore orbit drag releases

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);

      // 1. Check clash markers first (unless placing a new clash)
      if (!placeClashModeRef.current && clashGroup.visible) {
        const clashHits = raycaster.intersectObjects(
          clashGroup.children,
          false,
        );
        const hitClashId = clashHits[0]?.object?.userData?.clashId as
          | string
          | undefined;
        if (hitClashId) {
          callbacksRef.current.onSelectClash(hitClashId);
          return;
        }
      }

      // 2. Check loaded BIM meshes
      const meshHits = modelGroup.visible
        ? raycaster.intersectObjects(modelGroup.children, true)
        : [];
      const firstMeshHit = meshHits.find((h) => h.object instanceof THREE.Mesh);

      if (placeClashModeRef.current || e.shiftKey) {
        if (firstMeshHit) {
          callbacksRef.current.onPickCoordinate({
            x: Number(firstMeshHit.point.x.toFixed(2)),
            y: Number(firstMeshHit.point.y.toFixed(2)),
            z: Number(firstMeshHit.point.z.toFixed(2)),
          });
          return;
        }
        // Fallback intersect y=0 ground plane
        const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const targetVec = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(groundPlane, targetVec)) {
          callbacksRef.current.onPickCoordinate({
            x: Number(targetVec.x.toFixed(2)),
            y: 0,
            z: Number(targetVec.z.toFixed(2)),
          });
        }
        return;
      }

      if (firstMeshHit && firstMeshHit.object instanceof THREE.Mesh) {
        callbacksRef.current.onSelectElement(
          extractMeshInfo(firstMeshHit.object),
        );
      } else {
        callbacksRef.current.onSelectElement(null);
      }
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 1);
      const h = Math.max(entry.contentRect.height, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let animFrameId = 0;
    const renderLoop = () => {
      animFrameId = window.requestAnimationFrame(renderLoop);
      controls.update();
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      window.cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      disposeObject3D(modelGroup);
      disposeObject3D(clashGroup);
      grid.dispose();
      axes.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      modelGroupRef.current = null;
      clashGroupRef.current = null;
    };
  }, []);

  // 2. Load actual glTF/GLB geometry whenever selected model or localBufferOverride changes
  const modelId = model?.id;
  const modelName = model?.name;
  const modelFileUrl = model?.fileUrl;

  useEffect(() => {
    const modelGroup = modelGroupRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!modelGroup || !camera || !controls) return;

    let cancelled = false;
    const emissiveCache = originalEmissiveRef.current;
    emissiveCache.clear();
    disposeObject3D(modelGroup);
    modelGroup.clear();
    callbacksRef.current.onSelectElement(null);
    callbacksRef.current.onNodesDiscovered([]);
    setModelNotice(null);

    if ((!modelId || !modelFileUrl) && !localBufferOverride) {
      setRendererStatus("WebGL Idle — No Model Selected");
      return;
    }

    const loadGeometry = async () => {
      const loader = new GLTFLoader();
      setIsLoadingModel(true);

      try {
        let gltfScene: THREE.Group;

        if (localBufferOverride) {
          setRendererStatus("Parsing local glTF binary...");
          const parsed = await loader.parseAsync(localBufferOverride, "");
          gltfScene = parsed.scene;
        } else if (modelId && modelFileUrl) {
          const format = getModelFormat(modelFileUrl);
          if (format !== "glb" && format !== "gltf") {
            setModelNotice(
              `Model "${modelName ?? "Selected Model"}" uses ${format === "ifc" ? ".IFC" : "external CAD/URN"} metadata. In-browser Three.js WebGL mesh inspection supports .glb and .gltf files — upload a .glb/.gltf export to render geometry.`,
            );
            setRendererStatus(
              "Metadata Mode (Upload .glb/.gltf for 3D meshes)",
            );
            return;
          }

          setRendererStatus("Loading glTF model into WebGL...");
          if (isManagedStorageUrl(modelFileUrl)) {
            const binary = await bimApi.fetchModelBinary(modelId);
            if (cancelled) return;
            const parsed = await loader.parseAsync(binary, "");
            gltfScene = parsed.scene;
          } else {
            const loaded = await loader.loadAsync(modelFileUrl);
            gltfScene = loaded.scene;
          }
        } else {
          return;
        }

        if (cancelled) {
          disposeObject3D(gltfScene);
          return;
        }

        const discovered: BimInspectedElement[] = [];
        gltfScene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const mat = Array.isArray(obj.material)
              ? obj.material[0]
              : obj.material;
            if (
              mat &&
              "emissive" in mat &&
              mat.emissive instanceof THREE.Color
            ) {
              emissiveCache.set(obj.uuid, mat.emissive.clone());
            }
            discovered.push(extractMeshInfo(obj));
          }
        });

        modelGroup.add(gltfScene);

        // Fit camera cleanly to model bounding box
        const box = new THREE.Box3().setFromObject(gltfScene);
        if (!box.isEmpty()) {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 2);
          const dist = maxDim * 1.55;
          const nextPos = new THREE.Vector3(
            center.x + dist * 0.75,
            center.y + dist * 0.55,
            center.z + dist * 0.85,
          );
          defaultCameraRef.current = {
            position: nextPos.clone(),
            target: center.clone(),
          };
          camera.position.copy(nextPos);
          controls.target.copy(center);
          controls.update();
        }

        callbacksRef.current.onNodesDiscovered(discovered);
        setRendererStatus(
          `WebGL Active (${discovered.length} ${discovered.length === 1 ? "mesh" : "meshes"})`,
        );
      } catch (err) {
        if (!cancelled) {
          setModelNotice(
            err instanceof Error
              ? `Could not load 3D model geometry: ${err.message}`
              : "Could not load 3D model geometry.",
          );
          setRendererStatus("Model Load Error");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingModel(false);
        }
      }
    };

    void loadGeometry();

    return () => {
      cancelled = true;
    };
  }, [modelId, modelName, modelFileUrl, localBufferOverride]);

  // 3. Render 3D clash markers cleanly at recorded (x, y, z) coordinates
  useEffect(() => {
    const clashGroup = clashGroupRef.current;
    if (!clashGroup) return;

    disposeObject3D(clashGroup);
    clashGroup.clear();

    const clashes = model?.clashes ?? [];
    for (const clash of clashes) {
      const color =
        clash.status === "resolved"
          ? 0x22c55e
          : clash.status === "ignored"
            ? 0x9ca3af
            : 0xef4444;
      const pinGeo = new THREE.SphereGeometry(0.24, 16, 16);
      const pinMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      });
      const marker = new THREE.Mesh(pinGeo, pinMat);
      marker.position.set(clash.x ?? 0, clash.y ?? 1, clash.z ?? 0);
      marker.userData.clashId = clash.id;
      marker.name = `Clash_${clash.title}`;
      clashGroup.add(marker);
    }
  }, [model?.clashes]);

  // 4. Sync layer visibility + wireframe setting
  useEffect(() => {
    if (modelGroupRef.current) {
      modelGroupRef.current.visible = layers.model;
      modelGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const mat of mats) {
            if (mat && "wireframe" in mat) {
              mat.wireframe = wireframe;
            }
          }
        }
      });
    }
    if (gridRef.current) gridRef.current.visible = layers.grid;
    if (axesRef.current) axesRef.current.visible = layers.axes;
    if (clashGroupRef.current) clashGroupRef.current.visible = layers.clashes;
  }, [layers, wireframe]);

  // 5. Highlight selected mesh element
  useEffect(() => {
    const modelGroup = modelGroupRef.current;
    if (!modelGroup) return;

    modelGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = Array.isArray(obj.material)
          ? obj.material[0]
          : obj.material;
        if (mat && "emissive" in mat && mat.emissive instanceof THREE.Color) {
          if (obj.uuid === selectedElementUuid) {
            mat.emissive.setHex(0xa68b5b);
          } else {
            const orig = originalEmissiveRef.current.get(obj.uuid);
            if (orig) {
              mat.emissive.copy(orig);
            } else {
              mat.emissive.setHex(0x000000);
            }
          }
        }
      }
    });
  }, [selectedElementUuid]);

  // 6. Focus camera on clash coordinates
  useEffect(() => {
    if (!focusTarget || !cameraRef.current || !controlsRef.current) return;
    const target = new THREE.Vector3(
      focusTarget.x,
      focusTarget.y,
      focusTarget.z,
    );
    controlsRef.current.target.copy(target);
    cameraRef.current.position.set(
      target.x + 3.5,
      target.y + 2.5,
      target.z + 3.5,
    );
    controlsRef.current.update();
  }, [focusTarget]);

  // 7. Reset camera view
  useEffect(() => {
    if (resetCameraKey === 0 || !cameraRef.current || !controlsRef.current) {
      return;
    }
    cameraRef.current.position.copy(defaultCameraRef.current.position);
    controlsRef.current.target.copy(defaultCameraRef.current.target);
    controlsRef.current.update();
  }, [resetCameraKey]);

  return (
    <div className="relative flex-1 w-full h-full min-h-[420px] bg-[#0B0B0C] overflow-hidden">
      <div
        ref={containerRef}
        className={`w-full h-full ${placeClashMode ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
      />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0B0C]/95 p-6 text-center z-20">
          <AlertTriangle className="h-10 w-10 text-amber-500 mb-3" />
          <h3 className="text-base font-medium text-white mb-1">
            WebGL Unavailable
          </h3>
          <p className="text-xs text-[#A3A3A3] max-w-md">{webglError}</p>
        </div>
      )}

      {!webglError && !model && !localBufferOverride && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10">
          <Box className="h-14 w-14 text-[#A68B5B]/70 mb-3" />
          <h3 className="text-lg font-light text-white mb-1">
            No 3D Model Selected
          </h3>
          <p className="text-xs text-[#8A8A8A] max-w-sm">
            Upload a .glb or .gltf structural model (or generate the sample
            structural bay) to inspect meshes and coordinate clashes in WebGL.
          </p>
        </div>
      )}

      {isLoadingModel && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-[1px] z-20">
          <Loader2 className="h-7 w-7 text-[#A68B5B] animate-spin mb-2" />
          <span className="text-xs text-white">{rendererStatus}</span>
        </div>
      )}

      {modelNotice && !isLoadingModel && (
        <div className="absolute bottom-14 left-4 right-4 sm:right-auto sm:max-w-lg z-10 bg-[#18181B]/95 border border-amber-700/60 text-amber-100 rounded px-3.5 py-2.5 text-xs flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{modelNotice}</span>
        </div>
      )}

      {/* Honest Renderer Telemetry Pill */}
      <div className="absolute bottom-4 left-4 z-10 bg-[#141414]/90 backdrop-blur-sm border border-[#2A2A2A] rounded px-3 py-1.5 flex items-center gap-2 pointer-events-none">
        <span
          className={`h-2 w-2 rounded-full ${
            webglError
              ? "bg-red-500"
              : rendererStatus.startsWith("WebGL Active")
                ? "bg-emerald-500"
                : "bg-[#A68B5B]"
          }`}
        />
        <span
          className="text-[11px] text-[#E5E5E5]"
          data-testid="bim-renderer-status"
        >
          {rendererStatus}
        </span>
      </div>
    </div>
  );
};
