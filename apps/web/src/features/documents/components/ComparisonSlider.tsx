import { useState, useEffect } from "react";

interface ComparisonSliderProps {
  position: number; // 0 to 100
  onChange: (pos: number) => void;
}

export function ComparisonSlider({ position, onChange }: ComparisonSliderProps) {
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const handleMouseUp = () => setIsDragging(false);
    
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      
      const container = document.getElementById("diff-viewport-container");
      if (!container) return;
      
      const rect = container.getBoundingClientRect();
      let newPos = ((e.clientX - rect.left) / rect.width) * 100;
      
      // Clamp between 0 and 100
      newPos = Math.max(0, Math.min(100, newPos));
      onChange(newPos);
    };

    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, onChange]);

  return (
    <div 
      className="absolute top-0 bottom-0 z-50 cursor-col-resize group flex items-center justify-center transform -translate-x-1/2"
      style={{ left: `${position}%` }}
      onMouseDown={(e) => {
        e.preventDefault(); // Prevent text selection
        setIsDragging(true);
      }}
    >
      <div className="w-0.5 h-full bg-[#A68B5B] shadow-[0_0_10px_rgba(166,139,91,0.5)] group-hover:w-1 transition-all" />
      
      <div className="absolute w-8 h-8 rounded-full bg-[#111111] border-2 border-[#A68B5B] flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
        <div className="flex gap-1">
          <div className="w-0.5 h-3 bg-[#718096]" />
          <div className="w-0.5 h-3 bg-[#718096]" />
        </div>
      </div>
    </div>
  );
}
