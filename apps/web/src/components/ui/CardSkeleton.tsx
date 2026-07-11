import { Skeleton } from "@/components/ui/Skeleton";

export function CardSkeleton() {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 h-64 flex flex-col justify-between">
      <div>
        <Skeleton className="h-6 w-3/4 mb-4" />
        <Skeleton className="h-4 w-1/2 mb-2" />
        <Skeleton className="h-4 w-1/4" />
      </div>
      <div className="flex justify-between items-end mt-6 pt-4 border-t border-[#1A1A1A]">
        <div className="flex -space-x-2">
          <Skeleton className="h-8 w-8 rounded-full border-2 border-[#0A0A0A]" />
          <Skeleton className="h-8 w-8 rounded-full border-2 border-[#0A0A0A]" />
        </div>
        <Skeleton className="h-6 w-24" />
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}
