import React, { useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { materialsApi } from "@/lib/api";
import { QrScannerModal } from "../components/QrScannerModal";
import { StockLevelBar } from "../components/StockLevelBar";

export const InventoryPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const { data: summary, isLoading: isLoadingSummary } = useQuery({
    queryKey: ["inventory-summary", projectId],
    queryFn: () => materialsApi.getSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: materials, isLoading: isLoadingMaterials } = useQuery({
    queryKey: ["materials", projectId, filterStatus],
    queryFn: () =>
      materialsApi.getProjectMaterials(
        projectId!,
        filterStatus ? { status: filterStatus } : undefined,
      ),
    enabled: !!projectId,
  });

  const handleScan = async (qrCode: string) => {
    try {
      const result = await materialsApi.scanQrCode(qrCode);
      if (result && result.id) {
        navigate(`/projects/${projectId}/inventory/${result.id}`);
      }
    } catch (err) {
      alert("Material not found for this QR code.");
    }
  };

  const filteredMaterials = materials?.filter(
    (m) =>
      m.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.sku.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  if (isLoadingSummary || isLoadingMaterials)
    return (
      <div className="p-8">
        <LoadingSpinner />
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start">
        <PageHeader
          title="Inventory & Materials"
          description="Track stock levels, deliveries, and material usage."
        />
        <div className="flex gap-3 mt-4">
          <button
            onClick={() => setIsScannerOpen(true)}
            className="flex items-center gap-2 bg-[#A68B5B] hover:bg-[#8A7048] text-black px-4 py-2 rounded font-medium transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <rect x="7" y="7" width="3" height="3"></rect>
              <rect x="14" y="7" width="3" height="3"></rect>
              <rect x="7" y="14" width="3" height="3"></rect>
              <rect x="14" y="14" width="3" height="3"></rect>
            </svg>
            Scan Material
          </button>
        </div>
      </div>

      {/* Dashboard Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
          <div className="text-gray-400 text-sm font-medium mb-1">
            Total Items
          </div>
          <div className="text-2xl font-bold text-white">
            {summary?.totalItems || 0}
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
          <div className="text-gray-400 text-sm font-medium mb-1">
            Total Value
          </div>
          <div className="text-2xl font-bold text-white">
            $
            {(summary?.totalValue || 0).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
          <div className="text-red-400 text-sm font-medium mb-1">
            Low/Out of Stock
          </div>
          <div className="text-2xl font-bold text-red-500">
            {summary?.lowStockCount || 0}
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
          <div className="text-orange-400 text-sm font-medium mb-1">
            Waste This Month
          </div>
          <div className="text-2xl font-bold text-orange-500">
            {summary?.wasteThisMonth || 0}
          </div>
        </div>
      </div>

      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1A1A1A] flex flex-col md:flex-row gap-4 justify-between items-center bg-[#111]">
          <input
            type="text"
            placeholder="Search by name or SKU..."
            className="w-full md:w-64 bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select
            className="w-full md:w-48 bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B] text-sm"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="on_order">On Order</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-[#0A0A0A]">
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Item
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  SKU
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase">
                  Category
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase w-48">
                  Stock Level
                </th>
                <th className="border-b border-[#1A1A1A] py-3 px-4 text-xs font-medium text-gray-400 uppercase text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredMaterials?.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-500">
                    No materials found.
                  </td>
                </tr>
              ) : (
                filteredMaterials?.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-[#1A1A1A] hover:bg-[#111] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">{item.name}</div>
                      <div className="text-xs text-gray-500">
                        {item.storageLocation || "Unassigned Location"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-300">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-300 capitalize">
                      {item.category}
                    </td>
                    <td className="py-3 px-4">
                      <StockLevelBar
                        current={Number(item.quantityOnHand)}
                        minimum={
                          item.minimumStock
                            ? Number(item.minimumStock)
                            : undefined
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/projects/${projectId}/inventory/${item.id}`}
                        className="text-[#A68B5B] hover:text-white text-sm font-medium transition-colors"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleScan}
      />
    </div>
  );
};
