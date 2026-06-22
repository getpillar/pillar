import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { erpApi } from "@/lib/api";
import {
  Database,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Link as LinkIcon,
  Unlink,
} from "lucide-react";
import type { ErpProvider } from "@pillar/shared";

const PROVIDERS: { id: ErpProvider; name: string; logo: string }[] = [
  {
    id: "quickbooks_online",
    name: "QuickBooks Online",
    logo: "bg-green-100 text-green-700",
  },
  { id: "sage_300", name: "Sage 300 CRE", logo: "bg-blue-100 text-blue-700" },
  { id: "procore", name: "Procore", logo: "bg-orange-100 text-orange-700" },
];

export function ErpIntegrationPage() {
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState<ErpProvider | null>(null);

  const { data: connections, isLoading } = useQuery({
    queryKey: ["erp-connections"],
    queryFn: erpApi.getConnections,
  });

  const connectMutation = useMutation({
    mutationFn: erpApi.createConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["erp-connections"] });
      setConnecting(null);
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: erpApi.deleteConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["erp-connections"] });
    },
  });

  const syncMutation = useMutation({
    mutationFn: erpApi.syncConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["erp-connections"] });
    },
  });

  const handleConnect = (provider: ErpProvider, name: string) => {
    setConnecting(provider);
    connectMutation.mutate({ provider, displayName: name });
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center text-gray-500 animate-pulse">
        <RefreshCw className="mx-auto h-10 w-10 animate-spin text-gray-400 mb-4" />
        Loading integrations...
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Database className="h-6 w-6 text-indigo-600" />
          Financial & ERP Integrations
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Connect Pillar with your accounting software to automatically sync
          expenses, budgets, and subcontractor payments.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PROVIDERS.map((provider) => {
          const activeConnection = connections?.find(
            (c) => c.provider === provider.id,
          );
          const isConnected = !!activeConnection;

          return (
            <div
              key={provider.id}
              className={`border rounded-xl p-6 transition-all ${isConnected ? "border-indigo-500 ring-1 ring-indigo-500 bg-indigo-50/10" : "border-gray-200 bg-white"}`}
            >
              <div className="flex justify-between items-start mb-4">
                <div
                  className={`p-3 rounded-lg font-bold text-lg ${provider.logo}`}
                >
                  {provider.name.charAt(0)}
                </div>
                {isConnected ? (
                  <span className="flex items-center text-xs font-medium text-green-700 bg-green-100 px-2 py-1 rounded-full">
                    <CheckCircle2 className="w-3 h-3 mr-1" /> Connected
                  </span>
                ) : (
                  <span className="text-xs font-medium text-gray-500 bg-gray-100 px-2 py-1 rounded-full">
                    Not Connected
                  </span>
                )}
              </div>

              <h3 className="font-bold text-gray-900 mb-1">{provider.name}</h3>
              <p className="text-xs text-gray-500 mb-6">
                Two-way sync for invoices, expenses, and budget line items.
              </p>

              {isConnected ? (
                <div className="space-y-3">
                  <div className="text-xs text-gray-600 space-y-1">
                    <div className="flex justify-between">
                      <span>Last Sync:</span>
                      <span className="font-medium">
                        {activeConnection.lastSyncAt
                          ? new Date(
                              activeConnection.lastSyncAt as string,
                            ).toLocaleString()
                          : "Never"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Status:</span>
                      <span className="font-medium flex items-center gap-1">
                        {activeConnection.lastSyncStatus === "success" ? (
                          <CheckCircle2 className="w-3 h-3 text-green-600" />
                        ) : activeConnection.lastSyncStatus === "failed" ? (
                          <XCircle className="w-3 h-3 text-red-600" />
                        ) : (
                          <AlertCircle className="w-3 h-3 text-amber-600" />
                        )}
                        {activeConnection.lastSyncStatus || "Pending"}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-gray-100">
                    <button
                      onClick={() => syncMutation.mutate(activeConnection.id)}
                      disabled={syncMutation.isPending}
                      className="flex-1 bg-indigo-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-indigo-700 flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`}
                      />
                      Sync Now
                    </button>
                    <button
                      onClick={() =>
                        disconnectMutation.mutate(activeConnection.id)
                      }
                      disabled={disconnectMutation.isPending}
                      className="px-3 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 flex items-center justify-center"
                      title="Disconnect"
                    >
                      <Unlink className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => handleConnect(provider.id, provider.name)}
                  disabled={
                    connectMutation.isPending || connecting === provider.id
                  }
                  className="w-full bg-white border border-gray-300 text-gray-700 text-sm font-medium py-2 rounded-lg hover:bg-gray-50 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {connecting === provider.id ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <LinkIcon className="w-4 h-4" />
                  )}
                  Connect Account
                </button>
              )}
            </div>
          );
        })}
      </div>

      {connections && connections.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 mt-8">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-amber-900">
                Bidirectional Sync Enabled
              </h4>
              <p className="text-sm text-amber-800 mt-1">
                Data flows between Pillar and your ERP. In case of conflicts,
                the most recently updated record will take precedence. You can
                review synchronization logs in the advanced settings.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
