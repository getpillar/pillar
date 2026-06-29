import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { lienWaiversApi, type LienWaiver } from "../../../lib/api";
import { ArrowLeft, FileText, Download, Clock, CheckCircle } from "lucide-react";
import { formatCurrency, formatDate } from "@pillar/shared";

export function LienWaiversPage() {
  const { id } = useParams<{ id: string }>();

  const { data: response, isLoading } = useQuery({
    queryKey: ["project-lien-waivers", id],
    queryFn: () => lienWaiversApi.list(id!),
    enabled: !!id,
  });

  const waivers = response?.data?.data || [];

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "DRAFT":
        return <Clock className="w-4 h-4 text-amber-500" />;
      case "PENDING_SIGNATURE":
        return <Clock className="w-4 h-4 text-blue-500" />;
      case "SIGNED":
        return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      default:
        return <FileText className="w-4 h-4 text-slate-400" />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "DRAFT":
        return "Draft / Generating PDF";
      case "PENDING_SIGNATURE":
        return "Pending Signature";
      case "SIGNED":
        return "Signed";
      default:
        return status;
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      <Link
        to={`/projects/${id}`}
        className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300 mb-6 text-sm transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Project
      </Link>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-1">
            Lien Waivers
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Automatically generated Conditional and Unconditional Lien Waivers.
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 shadow-sm rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-500">Loading waivers...</div>
        ) : waivers.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="h-12 w-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900 dark:text-white mb-2">
              No Lien Waivers found
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Conditional waivers are generated when Purchase Orders are approved.
              Unconditional waivers are generated when Check Run payments clear.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
              <thead className="bg-slate-50 dark:bg-slate-800/50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Waiver ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Type
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Created
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-700">
                {waivers.map((waiver: LienWaiver) => (
                  <tr key={waiver.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <FileText className="h-5 w-5 text-slate-400 mr-2" />
                        <span className="text-sm font-medium text-slate-900 dark:text-white">
                          {waiver.id.split("-")[0]}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        waiver.type === "CONDITIONAL" 
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400" 
                          : "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400"
                      }`}>
                        {waiver.type}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                        {getStatusIcon(waiver.status)}
                        <span>{getStatusText(waiver.status)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-900 dark:text-white font-medium">
                      {formatCurrency(Number(waiver.amount))}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500 dark:text-slate-400">
                      {formatDate(waiver.createdAt)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      {waiver.documentUrl ? (
                        <a
                          href={waiver.documentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#A68B5B] hover:text-[#8E7548] inline-flex items-center gap-1 transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          View PDF
                        </a>
                      ) : (
                        <span className="text-slate-400 text-sm">Generating...</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
