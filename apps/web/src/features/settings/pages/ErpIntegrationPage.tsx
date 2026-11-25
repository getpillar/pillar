import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { erpApi } from "@/lib/api";
import { settingKeys } from "@/lib/query-keys";
import {
  Database,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Link as LinkIcon,
  Unlink,
  History,
  Lock,
  Clock,
} from "lucide-react";
import type { ErpProvider, ErpProviderStatus } from "@pillar/shared";
import { ErpSyncLogModal } from "@/features/settings/components/ErpSyncLogModal";

interface ProviderItem {
  id: ErpProvider;
  name: string;
  logo: string;
  status: ErpProviderStatus;
  description: string;
}

const PROVIDERS: ProviderItem[] = [
  {
    id: "quickbooks_online",
    name: "QuickBooks Online",
    logo: "bg-green-950/20 text-green-400",
    status: "active",
    description: "Two-way sync for invoices, expenses, and budget line items.",
  },
  {
    id: "sage_300",
    name: "Sage 300 CRE",
    logo: "bg-blue-100 text-[#8E7548]",
    status: "coming_soon",
    description:
      "Enterprise construction accounting and job costing synchronization.",
  },
  {
    id: "procore",
    name: "Procore",
    logo: "bg-orange-100 text-orange-700",
    status: "coming_soon",
    description:
      "Direct synchronization with Procore financials and project management.",
  },
  {
    id: "xero",
    name: "Xero",
    logo: "bg-sky-950/20 text-sky-400",
    status: "coming_soon",
    description:
      "Cloud-based accounting synchronization for modern construction teams.",
  },
];

export function ErpIntegrationPage() {
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState<ErpProvider | null>(null);
  const [selectedConnection, setSelectedConnection] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { data: connections, isLoading } = useQuery({
    queryKey: settingKeys.erpConnections(),
    queryFn: erpApi.getConnections,
  });

  const { data: remoteProviders } = useQuery({
    queryKey: settingKeys.erpProviders(),
    queryFn: erpApi.getProviders,
  });

  const providerList: ProviderItem[] = PROVIDERS.map((local) => {
    const remote = remoteProviders?.find((p) => p.id === local.id);
    return {
      ...local,
      status: remote?.status ?? local.status,
      description: remote?.description ?? local.description,
    };
  });

  const connectMutation = useMutation({
    mutationFn: erpApi.createConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingKeys.erpConnections() });
      setConnecting(null);
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: erpApi.deleteConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingKeys.erpConnections() });
    },
  });

  const syncMutation = useMutation({
    mutationFn: erpApi.syncConnection,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingKeys.erpConnections() });
    },
  });

  const handleConnect = (provider: ErpProvider, name: string) => {
    setConnecting(provider);
    connectMutation.mutate({ provider, displayName: name });
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center text-[#718096] animate-pulse">
        <RefreshCw className="mx-auto h-10 w-10 animate-spin text-[#4A5568] mb-4" />
        Loading integrations...
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <Database className="h-6 w-6 text-indigo-600" />
          Financial & ERP Integrations
        </h2>
        <p className="text-sm text-[#718096] mt-1">
          Connect Pillar with your accounting software to automatically sync
          expenses, budgets, and subcontractor payments.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {providerList.map((provider) => {
          const activeConnection = connections?.find(
            (c) => c.provider === provider.id,
          );
          const isConnected = !!activeConnection;
          const isComingSoon = provider.status === "coming_soon";

          return (
            <div
              key={provider.id}
              className={`border rounded p-6 transition-all flex flex-col justify-between ${isConnected ? "border-[#A68B5B] bg-[#A68B5B]/5" : "border-[#1A1A1A] bg-[#111111]"}`}
            >
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div
                    className={`p-3 rounded font-bold text-lg ${provider.logo}`}
                  >
                    {provider.name.charAt(0)}
                  </div>
                  {isConnected ? (
                    <span className="flex items-center text-xs font-medium text-green-400 bg-green-950/20 border border-green-900/30 px-2 py-1 rounded-full">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Connected
                    </span>
                  ) : isComingSoon ? (
                    <span className="flex items-center text-xs font-medium text-amber-400 bg-amber-950/20 border border-amber-900/30 px-2 py-1 rounded-full">
                      <Clock className="w-3 h-3 mr-1" /> Coming Soon
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#718096] bg-[#1A1A1A] border border-[#2A2A2A]/40 px-2 py-1 rounded-full">
                      Not Connected
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-white mb-1">{provider.name}</h3>
                <p className="text-xs text-[#718096] mb-6">
                  {provider.description}
                </p>
              </div>

              {isConnected ? (
                <div className="space-y-3">
                  <div className="text-xs text-[#718096] space-y-1">
                    <div className="flex justify-between">
                      <span>Last Sync:</span>
                      <span className="font-medium text-white">
                        {activeConnection.lastSyncAt
                          ? new Date(
                              activeConnection.lastSyncAt as string,
                            ).toLocaleString()
                          : "Never"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Status:</span>
                      <span className="font-medium flex items-center gap-1 text-white">
                        {activeConnection.lastSyncStatus === "success" ? (
                          <CheckCircle2 className="w-3 h-3 text-green-400" />
                        ) : activeConnection.lastSyncStatus === "failed" ? (
                          <XCircle className="w-3 h-3 text-red-400" />
                        ) : (
                          <AlertCircle className="w-3 h-3 text-amber-400" />
                        )}
                        <span className="capitalize">
                          {activeConnection.lastSyncStatus || "Pending"}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-2 border-t border-[#1A1A1A]">
                    <div className="flex gap-2">
                      <button
                        onClick={() => syncMutation.mutate(activeConnection.id)}
                        disabled={syncMutation.isPending}
                        className="flex-1 bg-[#A68B5B] hover:bg-[#A68B5B]/90 text-[#0A0A0A] text-sm font-semibold py-2 rounded flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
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
                        className="px-3 bg-red-950/20 text-red-400 border border-red-900/30 rounded hover:bg-red-900/30 flex items-center justify-center transition-all"
                        title="Disconnect"
                      >
                        <Unlink className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      onClick={() =>
                        setSelectedConnection({
                          id: activeConnection.id,
                          name: provider.name,
                        })
                      }
                      className="w-full py-1.5 bg-[#1A1A1A] hover:bg-[#2A2A2A] text-xs font-medium text-[#E1E1E1] hover:text-white rounded border border-[#2A2A2A] flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <History className="w-3.5 h-3.5 text-[#A68B5B]" />
                      View Sync Logs & Retry Errors
                    </button>
                  </div>
                </div>
              ) : isComingSoon ? (
                <button
                  disabled
                  className="w-full bg-[#111111] border border-[#222222] text-[#718096] text-sm font-medium py-2 rounded flex items-center justify-center gap-2 cursor-not-allowed opacity-60"
                >
                  <Lock className="w-4 h-4 text-[#718096]" />
                  Coming Soon
                </button>
              ) : (
                <button
                  onClick={() => handleConnect(provider.id, provider.name)}
                  disabled={
                    connectMutation.isPending || connecting === provider.id
                  }
                  className="w-full bg-[#0A0A0A] border border-[#1A1A1A] text-[#718096] hover:text-white text-sm font-medium py-2 rounded hover:bg-[#111111]/[0.02] flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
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
        <div className="bg-amber-950/10 border border-amber-900/30 rounded p-5 mt-8">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-400 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-amber-400">
                Bidirectional Sync Enabled
              </h4>
              <p className="text-sm text-[#E1E1E1] mt-1">
                Data flows between Pillar and your ERP. In case of conflicts,
                the most recently updated record will take precedence. You can
                review synchronization logs and retry failed items using the
                Sync History drawer.
              </p>
            </div>
          </div>
        </div>
      )}

      <ErpSyncLogModal
        isOpen={!!selectedConnection}
        onClose={() => setSelectedConnection(null)}
        connectionId={selectedConnection?.id ?? null}
        providerName={selectedConnection?.name ?? ""}
      />
    </div>
  );
}
