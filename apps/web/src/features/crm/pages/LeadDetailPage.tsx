import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useLead, useCreateLeadActivity } from "@/features/crm/hooks/useCrm";
import { LogActivityModal } from "@/features/crm/components/LogActivityModal";
import { BookingFormDialog } from "@/features/crm/components/BookingFormDialog";
import type { CreateLeadActivityInput } from "@pillar/shared";
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  DollarSign,
  Building,
} from "lucide-react";

export function LeadDetailPage() {
  const { leadId } = useParams<{ leadId: string }>();
  const { data: lead, isLoading } = useLead(leadId!);
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const createActivityMutation = useCreateLeadActivity();

  if (isLoading) return <div className="p-8">Loading Lead...</div>;
  if (!lead) return <div className="p-8">Lead not found</div>;

  const handleLogActivity = async (data: CreateLeadActivityInput) => {
    await createActivityMutation.mutateAsync({
      leadId: lead.id,
      data,
    });
    setIsActivityOpen(false);
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to="/crm/leads"
            className="p-2 hover:bg-gray-100 rounded-lg text-gray-500"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
              {lead.name}
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 capitalize border border-indigo-200">
                {lead.status.replace("_", " ")}
              </span>
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Source: {lead.source.replace("_", " ")} • Added on{" "}
              {new Date(lead.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setIsActivityOpen(true)}
            className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            Log Activity
          </button>
          <button
            onClick={() => setIsBookingOpen(true)}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors"
          >
            Convert to Booking
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-1 space-y-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <User className="w-4 h-4 text-gray-400" />
              Contact Details
            </h3>
            <div className="space-y-4">
              {lead.phone && (
                <div>
                  <label className="text-xs text-gray-500 font-medium">
                    Phone
                  </label>
                  <div className="text-sm text-gray-900 flex items-center gap-2 mt-0.5">
                    <Phone className="w-4 h-4 text-gray-400" />
                    {lead.phone}
                  </div>
                </div>
              )}
              {lead.email && (
                <div>
                  <label className="text-xs text-gray-500 font-medium">
                    Email
                  </label>
                  <div className="text-sm text-gray-900 flex items-center gap-2 mt-0.5">
                    <Mail className="w-4 h-4 text-gray-400" />
                    {lead.email}
                  </div>
                </div>
              )}
              <div>
                <label className="text-xs text-gray-500 font-medium">
                  AI Score
                </label>
                <div className="mt-1">
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full ${lead.score > 70 ? "bg-green-500" : lead.score > 30 ? "bg-yellow-500" : "bg-red-500"}`}
                      style={{ width: `${lead.score}%` }}
                    />
                  </div>
                  <span className="text-xs text-gray-600 mt-1 inline-block">
                    {lead.score}/100
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Building className="w-4 h-4 text-gray-400" />
              Requirements
            </h3>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-gray-500 font-medium">
                  Unit Type
                </label>
                <div className="text-sm text-gray-900 mt-0.5">
                  {lead.interestedUnitType || "Not specified"}
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 font-medium">
                  Budget
                </label>
                <div className="text-sm text-gray-900 flex items-center gap-1 mt-0.5">
                  <DollarSign className="w-4 h-4 text-gray-400" />
                  {lead.budget ? lead.budget.toLocaleString() : "Not specified"}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-span-2 space-y-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">
              Activity Timeline
            </h3>
            <div className="space-y-6 relative before:absolute before:inset-y-0 before:left-[11px] before:w-0.5 before:bg-gray-200">
              {lead.activities?.map((activity) => (
                <div key={activity.id} className="relative pl-8">
                  <span className="absolute left-0 top-1 w-6 h-6 rounded-full bg-indigo-100 border-4 border-white flex items-center justify-center">
                    <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                  </span>
                  <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-medium text-sm text-gray-900 capitalize">
                        {activity.type}
                      </span>
                      <span className="text-xs text-gray-500">
                        {new Date(activity.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600">{activity.summary}</p>
                    <p className="text-xs text-gray-400 mt-2">
                      By {activity.createdBy?.firstName}{" "}
                      {activity.createdBy?.lastName}
                    </p>
                  </div>
                </div>
              ))}
              {(!lead.activities || lead.activities.length === 0) && (
                <div className="pl-8 text-sm text-gray-500">
                  No activities logged yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <LogActivityModal
        leadId={lead.id}
        isOpen={isActivityOpen}
        onClose={() => setIsActivityOpen(false)}
        onSubmit={handleLogActivity}
        isSubmitting={createActivityMutation.isPending}
      />

      <BookingFormDialog
        leadId={lead.id}
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
        initialAgreementValue={lead.budget ?? undefined}
      />
    </div>
  );
}
