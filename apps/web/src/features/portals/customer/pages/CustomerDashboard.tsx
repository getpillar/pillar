import { useCustomerDashboard } from "@/features/portals/customer/hooks/useCustomerPortal";
import { LoadingSpinner } from "@/components/ui";
import {
  Building,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
} from "lucide-react";
import { format } from "date-fns";

interface Booking {
  id: string;
  unitNo: string;
  project: { name: string; address?: string };
  bookingDate: string | Date;
  agreementValue?: number;
}

interface Milestone {
  id: string;
  title: string;
  status: string;
  date: string | Date;
  targetDate?: string | Date;
}

export function CustomerDashboard() {
  const { data, isLoading } = useCustomerDashboard();

  if (isLoading) return <LoadingSpinner />;
  if (!data) return null;

  return (
    <div className="space-y-8 pb-20 md:pb-8">
      {/* Welcome Section */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-white shadow-xl">
        <div className="relative z-10">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Welcome back, {data.customer.firstName}!
          </h1>
          <p className="mt-2 text-blue-100 max-w-xl text-lg">
            Here's the latest update on your property investments and upcoming
            construction milestones.
          </p>
        </div>
        {/* Abstract decorative background */}
        <div className="absolute -right-10 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl mix-blend-overlay"></div>
        <div className="absolute -bottom-24 left-20 h-72 w-72 rounded-full bg-blue-400/20 blur-2xl"></div>
      </div>

      <div className="grid gap-6 md:grid-cols-12">
        {/* My Properties Section */}
        <div className="md:col-span-8 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              My Properties
            </h2>
          </div>

          {data.bookings.map((booking: Booking) => (
            <div
              key={booking.id}
              className="group relative overflow-hidden rounded-2xl border bg-white p-6 shadow-sm transition-all hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
                    <Building className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      Unit {booking.unitNo}
                    </h3>
                    <p className="text-sm text-slate-500">
                      Booked on{" "}
                      {format(new Date(booking.bookingDate), "MMM dd, yyyy")}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-6 text-sm">
                  <div className="flex flex-col items-end">
                    <span className="text-slate-500">Agreement Value</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      ${Number(booking.agreementValue).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="mt-6 flex flex-wrap gap-3 pt-4 border-t dark:border-slate-800">
                <button className="flex items-center gap-2 rounded-lg bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">
                  <FileText className="h-4 w-4" /> Documents
                </button>
                <button className="flex items-center gap-2 rounded-lg bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">
                  <CreditCard className="h-4 w-4" /> Make Payment
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Timeline / Milestones */}
        <div className="md:col-span-4 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Upcoming Milestones
            </h2>
          </div>

          <div className="rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {data.upcomingMilestones.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">
                No upcoming milestones
              </p>
            ) : (
              <div className="relative space-y-6 before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-blue-200 before:via-slate-200 before:to-transparent dark:before:from-blue-900 dark:before:via-slate-800">
                {data.upcomingMilestones.map((milestone: Milestone) => (
                  <div
                    key={milestone.id}
                    className="relative flex items-center gap-4"
                  >
                    <div className="absolute left-0 flex h-10 w-10 items-center justify-center rounded-full bg-white border-2 border-blue-200 shadow-sm dark:bg-slate-900 dark:border-blue-900 z-10">
                      {milestone.status === "completed" ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <Clock className="h-4 w-4 text-blue-500" />
                      )}
                    </div>
                    <div className="pl-14">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {milestone.title}
                      </h4>
                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                        <CalendarDays className="h-3 w-3" />
                        {milestone.targetDate
                          ? format(
                              new Date(milestone.targetDate),
                              "MMM dd, yyyy",
                            )
                          : "TBD"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
