import React from "react";

interface StockLevelBarProps {
  current: number;
  minimum?: number | null;
  capacity?: number; // Estimated max capacity for the bar scale, defaults to max(current*1.2, minimum*2)
}

export const StockLevelBar: React.FC<StockLevelBarProps> = ({
  current,
  minimum,
}) => {
  const minThreshold = minimum || 0;

  let statusColor = "bg-green-500";
  if (current <= 0) {
    statusColor = "bg-red-500";
  } else if (minThreshold > 0 && current <= minThreshold) {
    statusColor = "bg-yellow-500";
  }

  // Calculate percentage for visual bar
  const maxScale = Math.max(current * 1.5, minThreshold * 2, 100);
  const percentage = Math.min((current / maxScale) * 100, 100);
  const minPercentage = Math.min((minThreshold / maxScale) * 100, 100);

  return (
    <div className="w-full">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-white font-medium">
          {current.toLocaleString()} in stock
        </span>
        {minThreshold > 0 && (
          <span className="text-gray-500">
            Min: {minThreshold.toLocaleString()}
          </span>
        )}
      </div>
      <div className="relative h-2 bg-[#1A1A1A] rounded-full overflow-hidden">
        <div
          className={`absolute top-0 left-0 h-full ${statusColor} transition-all duration-500 ease-out`}
          style={{ width: `${percentage}%` }}
        />
        {minThreshold > 0 && (
          <div
            className="absolute top-0 h-full w-0.5 bg-white/50 z-10"
            style={{ left: `${minPercentage}%` }}
            title="Minimum Stock Level"
          />
        )}
      </div>
    </div>
  );
};
