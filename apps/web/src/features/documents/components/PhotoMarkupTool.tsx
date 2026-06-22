import { useState, useEffect } from "react";
import type Konva from "konva";
import {
  Stage,
  Layer,
  Image as KonvaImage,
  Circle,
  Arrow,
  Text,
} from "react-konva";
import useImage from "use-image";
import {
  Undo,
  Eraser,
  Type,
  Circle as CircleIcon,
  ArrowUpRight,
  Check,
  X,
} from "lucide-react";

export type AnnotationType = "circle" | "arrow" | "text";

export interface Annotation {
  id: string;
  type: AnnotationType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  text?: string;
  color: string;
}

interface PhotoMarkupToolProps {
  photoUrl: string;
  initialAnnotations?: Annotation[];
  onSave: (annotations: Annotation[]) => void;
  onCancel: () => void;
}

const COLORS = [
  "#ef4444",
  "#f59e0b",
  "#22c55e",
  "#3b82f6",
  "#ffffff",
  "#000000",
];

export function PhotoMarkupTool({
  photoUrl,
  initialAnnotations = [],
  onSave,
  onCancel,
}: PhotoMarkupToolProps) {
  const [image] = useImage(photoUrl, "anonymous"); // Use anonymous crossOrigin if needed
  const [annotations, setAnnotations] =
    useState<Annotation[]>(initialAnnotations);
  const [currentTool, setCurrentTool] = useState<AnnotationType>("arrow");
  const [currentColor, setCurrentColor] = useState<string>("#ef4444");
  const [isDrawing, setIsDrawing] = useState(false);
  const [newAnnotation, setNewAnnotation] = useState<Annotation | null>(null);

  const [dimensions, setDimensions] = useState({
    width: 800,
    height: 600,
    scale: 1,
  });

  useEffect(() => {
    if (image) {
      const maxWidth = window.innerWidth * 0.8;
      const maxHeight = window.innerHeight * 0.7;
      const scale = Math.min(
        maxWidth / image.width,
        maxHeight / image.height,
        1,
      );
      setDimensions({
        width: image.width * scale,
        height: image.height * scale,
        scale,
      });
    }
  }, [image]);

  const handleMouseDown = (
    e: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
  ) => {
    const stage = e.target.getStage();
    if (!stage) return;

    if (currentTool === "text") {
      const pos = stage.getPointerPosition();
      if (!pos) return;
      // Adjust for scale
      const x = pos.x / dimensions.scale;
      const y = pos.y / dimensions.scale;

      const text = window.prompt("Enter text:");
      if (text) {
        setAnnotations([
          ...annotations,
          {
            id: Date.now().toString(),
            type: "text",
            x,
            y,
            text,
            color: currentColor,
          },
        ]);
      }
      return;
    }

    setIsDrawing(true);
    const pos = stage.getPointerPosition();
    if (!pos) return;
    const x = pos.x / dimensions.scale;
    const y = pos.y / dimensions.scale;

    setNewAnnotation({
      id: Date.now().toString(),
      type: currentTool,
      x,
      y,
      width: 0,
      height: 0,
      color: currentColor,
    });
  };

  const handleMouseMove = (
    e: Konva.KonvaEventObject<MouseEvent | TouchEvent>,
  ) => {
    if (!isDrawing || !newAnnotation) return;
    const stage = e.target.getStage();
    if (!stage) return;
    const pos = stage.getPointerPosition();
    if (!pos) return;
    const x = pos.x / dimensions.scale;
    const y = pos.y / dimensions.scale;

    setNewAnnotation({
      ...newAnnotation,
      width: x - newAnnotation.x,
      height: y - newAnnotation.y,
    });
  };

  const handleMouseUp = () => {
    if (isDrawing && newAnnotation) {
      if (
        Math.abs(newAnnotation.width || 0) > 5 ||
        Math.abs(newAnnotation.height || 0) > 5
      ) {
        setAnnotations([...annotations, newAnnotation]);
      }
      setNewAnnotation(null);
    }
    setIsDrawing(false);
  };

  const renderAnnotation = (ann: Annotation) => {
    if (ann.type === "circle") {
      const radius = Math.max(
        Math.abs(ann.width || 0),
        Math.abs(ann.height || 0),
      );
      return (
        <Circle
          key={ann.id}
          x={ann.x}
          y={ann.y}
          radius={radius}
          stroke={ann.color}
          strokeWidth={4}
        />
      );
    }
    if (ann.type === "arrow") {
      return (
        <Arrow
          key={ann.id}
          points={[
            ann.x,
            ann.y,
            ann.x + (ann.width || 0),
            ann.y + (ann.height || 0),
          ]}
          stroke={ann.color}
          fill={ann.color}
          strokeWidth={4}
          pointerLength={10}
          pointerWidth={10}
        />
      );
    }
    if (ann.type === "text") {
      return (
        <Text
          key={ann.id}
          x={ann.x}
          y={ann.y}
          text={ann.text || ""}
          fill={ann.color}
          fontSize={24}
          fontFamily="sans-serif"
          fontStyle="bold"
        />
      );
    }
    return null;
  };

  return (
    <div className="flex flex-col h-full w-full bg-gray-900 rounded-lg overflow-hidden border border-gray-700">
      <div className="flex items-center justify-between p-3 bg-gray-800 text-white border-b border-gray-700 shrink-0">
        <div className="flex items-center space-x-2">
          <button
            className={`p-2 rounded transition-colors ${currentTool === "arrow" ? "bg-blue-600" : "bg-gray-700 hover:bg-gray-600"}`}
            onClick={() => setCurrentTool("arrow")}
            title="Arrow Tool"
          >
            <ArrowUpRight size={20} />
          </button>
          <button
            className={`p-2 rounded transition-colors ${currentTool === "circle" ? "bg-blue-600" : "bg-gray-700 hover:bg-gray-600"}`}
            onClick={() => setCurrentTool("circle")}
            title="Circle Tool"
          >
            <CircleIcon size={20} />
          </button>
          <button
            className={`p-2 rounded transition-colors ${currentTool === "text" ? "bg-blue-600" : "bg-gray-700 hover:bg-gray-600"}`}
            onClick={() => setCurrentTool("text")}
            title="Text Tool"
          >
            <Type size={20} />
          </button>

          <div className="h-6 w-px bg-gray-600 mx-2" />

          <div className="flex space-x-1">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setCurrentColor(c)}
                className={`w-8 h-8 rounded-full border-2 transition-all ${currentColor === c ? "border-blue-400 scale-110" : "border-transparent"}`}
                style={{ backgroundColor: c }}
                title={`Color: ${c}`}
              />
            ))}
          </div>

          <div className="h-6 w-px bg-gray-600 mx-2" />

          <button
            className="p-2 rounded bg-gray-700 hover:bg-gray-600 transition-colors disabled:opacity-50"
            onClick={() => setAnnotations(annotations.slice(0, -1))}
            disabled={annotations.length === 0}
            title="Undo Last"
          >
            <Undo size={20} />
          </button>
          <button
            className="p-2 rounded bg-gray-700 hover:bg-red-600 transition-colors disabled:opacity-50"
            onClick={() => setAnnotations([])}
            disabled={annotations.length === 0}
            title="Clear All"
          >
            <Eraser size={20} />
          </button>
        </div>
        <div className="flex space-x-2">
          <button
            className="px-4 py-2 bg-gray-700 rounded hover:bg-gray-600 flex items-center space-x-2 transition-colors"
            onClick={onCancel}
          >
            <X size={18} />
            <span>Cancel</span>
          </button>
          <button
            className="px-4 py-2 bg-blue-600 rounded hover:bg-blue-500 flex items-center space-x-2 transition-colors"
            onClick={() => onSave(annotations)}
          >
            <Check size={18} />
            <span>Save Markup</span>
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto flex items-center justify-center bg-gray-950 p-4 relative">
        {!image && (
          <div className="absolute inset-0 flex items-center justify-center text-gray-400">
            Loading image for markup...
          </div>
        )}
        {image && (
          <div className="shadow-2xl ring-1 ring-white/10">
            <Stage
              width={dimensions.width}
              height={dimensions.height}
              scaleX={dimensions.scale}
              scaleY={dimensions.scale}
              className={`bg-black ${currentTool === "text" ? "cursor-text" : "cursor-crosshair"}`}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onTouchStart={handleMouseDown}
              onTouchMove={handleMouseMove}
              onTouchEnd={handleMouseUp}
            >
              <Layer>
                <KonvaImage image={image} />
                {annotations.map(renderAnnotation)}
                {newAnnotation && renderAnnotation(newAnnotation)}
              </Layer>
            </Stage>
          </div>
        )}
      </div>
    </div>
  );
}
