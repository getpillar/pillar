import { Skeleton } from "@/components/ui/Skeleton";

export function TableSkeleton({
  columns = 4,
  rows = 5,
}: {
  columns?: number;
  rows?: number;
}) {
  return (
    <div className="w-full">
      {/* Header Row */}
      <div
        className="grid border-b border-[#1A1A1A] py-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }).map((_, i) => (
          <div key={i} className="px-4">
            <Skeleton className="h-4 w-24" />
          </div>
        ))}
      </div>

      {/* Body Rows */}
      <div className="flex flex-col gap-1 mt-2">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid py-4 border-b border-[#1A1A1A]/50"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: columns }).map((_, colIndex) => (
              <div key={colIndex} className="px-4">
                <Skeleton
                  className={`h-4 ${colIndex === 0 ? "w-32" : "w-20"}`}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
