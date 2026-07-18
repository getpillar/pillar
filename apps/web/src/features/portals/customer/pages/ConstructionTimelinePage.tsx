import { useCustomerDashboard } from "@/features/portals/customer/hooks/useCustomerPortal";
import { LoadingSpinner } from "@/components/ui";
import { CheckCircle2, Clock } from "lucide-react";
import { format } from "date-fns";

interface Milestone {
  id: string;
  title: string;
  status: string;
  date: string | Date;
  targetDate?: string | Date;
  completedAt?: string | Date;
  imageUrl?: string;
  description?: string;
}

export function ConstructionTimelinePage() {
  const { data, isLoading } = useCustomerDashboard();

  if (isLoading) return <LoadingSpinner />;
  if (!data) return null;

  return (
    <div className="space-y-8 max-w-4xl mx-auto pb-20 md:pb-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Construction Timeline
        </h1>
        <p className="mt-2 text-slate-500">
          Track the progress of your project from groundbreaking to handover.
        </p>
      </div>

      <div className="relative border-l-2 border-slate-200 dark:border-slate-800 ml-4 space-y-12">
        {data.upcomingMilestones.length === 0 ? (
          <div className="pl-6 text-slate-500">No milestones tracked yet.</div>
        ) : (
          data.upcomingMilestones.map((milestone: Milestone) => {
            const isCompleted = milestone.status === "completed";
            const isInProgress = milestone.status === "in_progress";

            return (
              <div key={milestone.id} className="relative pl-8 sm:pl-12 group">
                {/* Timeline dot */}
                <div
                  className={`absolute -left-[11px] top-1 h-5 w-5 rounded-full border-4 border-white dark:border-slate-950 ${isCompleted ? "bg-emerald-500" : isInProgress ? "bg-blue-500 animate-pulse" : "bg-slate-300 dark:bg-slate-700"}`}
                ></div>

                <div
                  className={`p-6 rounded-2xl border transition-all ${isInProgress ? "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-800" : "bg-white dark:bg-slate-900 dark:border-slate-800"}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`text-xs font-semibold px-2 py-1 rounded-full uppercase tracking-wider ${isCompleted ? "bg-emerald-100 text-emerald-700" : isInProgress ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}
                        >
                          {milestone.status.replace("_", " ")}
                        </span>
                        {milestone.targetDate && (
                          <span className="text-sm font-medium text-slate-500 flex items-center gap-1">
                            <Clock className="h-4 w-4" />
                            {format(
                              new Date(milestone.targetDate),
                              "MMMM yyyy",
                            )}
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                        {milestone.title}
                      </h3>
                    </div>
                    {isCompleted && milestone.completedAt && (
                      <div className="text-sm font-medium text-emerald-600 flex items-center gap-1 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-100 dark:bg-emerald-900/20 dark:border-emerald-800">
                        <CheckCircle2 className="h-4 w-4" />
                        Completed{" "}
                        {format(new Date(milestone.completedAt), "MMM dd")}
                      </div>
                    )}
                  </div>

                  {milestone.description && (
                    <p className="text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
                      {milestone.description}
                    </p>
                  )}

                  {milestone.imageUrl && (
                    <div className="mt-4 overflow-hidden rounded-xl border dark:border-slate-800">
                      <img
                        src={milestone.imageUrl}
                        alt={milestone.title}
                        className="w-full h-48 object-cover hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
