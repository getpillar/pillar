import React, { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { materialsApi } from "@/lib/api";
import { QrCodeLabel } from "../components/QrCodeLabel";
import { StockLevelBar } from "../components/StockLevelBar";
import { TransactionForm } from "../components/TransactionForm";

export const MaterialDetailPage: React.FC = () => {
  const { projectId, materialId } = useParams<{
    projectId: string;
    materialId: string;
  }>();
  const [isLogTransactionOpen, setIsLogTransactionOpen] = useState(false);

  const { data: material, isLoading } = useQuery({
    queryKey: ["material", materialId],
    queryFn: () => materialsApi.getMaterial(materialId!),
    enabled: !!materialId,
  });

  if (isLoading)
    return (
      <div className="p-8">
        <LoadingSpinner />
      </div>
    );
  if (!material)
    return <div className="p-8 text-white">Material not found.</div>;

  return (
    <div className="space-y-6">
      <Link
        to={`/projects/${projectId}/inventory`}
        className="text-sm text-gray-400 hover:text-white flex items-center gap-1"
      >
        ← Back to Inventory
      </Link>

      <div className="flex flex-col md:flex-row justify-between items-start gap-4">
        <PageHeader
          title={material.name}
          description={`SKU: ${material.sku} • ${material.category}`}
        />
        <button
          onClick={() => setIsLogTransactionOpen(!isLogTransactionOpen)}
          className="bg-[#A68B5B] hover:bg-[#8A7048] text-black px-4 py-2 rounded font-medium transition-colors"
        >
          {isLogTransactionOpen ? "Cancel Action" : "Log Transaction"}
        </button>
      </div>

      {isLogTransactionOpen && (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6 animate-in slide-in-from-top-4 duration-300">
          <h3 className="text-lg font-semibold text-white mb-4">
            Log Inventory Action
          </h3>
          <TransactionForm
            materialId={material.id}
            projectId={projectId!}
            onCancel={() => setIsLogTransactionOpen(false)}
            onSuccess={() => setIsLogTransactionOpen(false)}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <h3 className="text-lg font-semibold text-white mb-4">
              Stock Overview
            </h3>
            <div className="mb-6">
              <StockLevelBar
                current={Number(material.quantityOnHand)}
                minimum={
                  material.minimumStock
                    ? Number(material.minimumStock)
                    : undefined
                }
              />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-[#1A1A1A]">
              <div>
                <div className="text-xs text-gray-500">Unit</div>
                <div className="font-medium text-white">
                  {material.unitOfMeasure}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500">Reserved</div>
                <div className="font-medium text-white">
                  {Number(material.quantityReserved).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500">Unit Cost</div>
                <div className="font-medium text-white">
                  $
                  {Number(material.unitCost || 0).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500">Total Value</div>
                <div className="font-medium text-[#A68B5B]">
                  $
                  {Number(material.totalValue || 0).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#1A1A1A]">
              <h3 className="text-lg font-semibold text-white">
                Transaction Ledger
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-[#111]">
                    <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                      Date
                    </th>
                    <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                      Type
                    </th>
                    <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                      Qty Change
                    </th>
                    <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                      Balance
                    </th>
                    <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                      Context
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {material.transactions?.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 text-center text-gray-500"
                      >
                        No transactions recorded.
                      </td>
                    </tr>
                  ) : (
                    material.transactions?.map((tx) => (
                      <tr
                        key={tx.id}
                        className="border-b border-[#1A1A1A] hover:bg-[#111]"
                      >
                        <td className="py-3 px-4 text-sm text-gray-300">
                          {new Date(tx.performedAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium capitalize ${
                              tx.transactionType === "delivery"
                                ? "bg-green-500/10 text-green-400"
                                : tx.transactionType === "waste"
                                  ? "bg-orange-500/10 text-orange-400"
                                  : "bg-blue-500/10 text-blue-400"
                            }`}
                          >
                            {tx.transactionType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm font-medium">
                          <span
                            className={
                              tx.transactionType === "delivery" ||
                              tx.transactionType === "return"
                                ? "text-green-400"
                                : "text-red-400"
                            }
                          >
                            {tx.transactionType === "delivery" ||
                            tx.transactionType === "adjustment"
                              ? "+"
                              : "-"}
                            {Number(tx.quantity).toLocaleString()}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm text-white">
                          {Number(tx.newQty).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-400">
                          {tx.taskDescription ||
                            tx.location ||
                            tx.referenceNumber ||
                            "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <h3 className="text-lg font-semibold text-white mb-4">
              Location & Logistics
            </h3>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-gray-500 mb-1">Storage Location</dt>
                <dd className="text-white bg-[#111] p-2 rounded border border-[#1A1A1A]">
                  {material.storageLocation || "Unassigned"}
                </dd>
              </div>
              {material.barcode && (
                <div>
                  <dt className="text-gray-500 mb-1">Manufacturer Barcode</dt>
                  <dd className="text-white font-mono">{material.barcode}</dd>
                </div>
              )}
            </dl>
          </div>

          {material.qrCode && (
            <QrCodeLabel
              qrCode={material.qrCode}
              sku={material.sku}
              name={material.name}
            />
          )}
        </div>
      </div>
    </div>
  );
};
