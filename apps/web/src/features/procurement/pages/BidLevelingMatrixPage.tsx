import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  useBidLevelingMatrix,
  useAddLevelingAdjustment,
  type BidLevelingMatrix,
} from "@/lib/api/bidding.api";

type MatrixBid = BidLevelingMatrix["bids"][0];
type MatrixItem = BidLevelingMatrix["packageItems"][0];
type MatrixAdjustment = MatrixBid["adjustments"][0];
type MatrixBidItem = MatrixBid["items"][0];
import { formatCurrency } from "@pillar/shared";
import { ArrowLeft, Plus, Info } from "lucide-react";

export function BidLevelingMatrixPage() {
  const { projectId, id: bidPackageId } = useParams();
  const { data: matrix, isLoading } = useBidLevelingMatrix(
    projectId!,
    bidPackageId!,
  );
  const { mutateAsync: addAdjustment, isPending: isAddingAdjustment } =
    useAddLevelingAdjustment();

  const [activePlugCell, setActivePlugCell] = useState<{
    bidId: string;
    itemId?: string;
  } | null>(null);
  const [plugAmount, setPlugAmount] = useState("");
  const [plugReason, setPlugReason] = useState("");

  if (isLoading) {
    return (
      <div className="p-8 text-center text-[#718096]">Loading matrix...</div>
    );
  }

  if (!matrix) {
    return (
      <div className="p-8 text-center text-[#718096]">
        Bid Package not found
      </div>
    );
  }

  const handleAddPlug = async (bidId: string, itemId?: string) => {
    if (!plugAmount || !plugReason) return;
    try {
      await addAdjustment({
        bidId,
        bidPackageItemId: itemId,
        amount: parseFloat(plugAmount),
        reason: plugReason,
      });
      setActivePlugCell(null);
      setPlugAmount("");
      setPlugReason("");
    } catch (error) {
      console.error("Failed to add plug:", error);
    }
  };

  const getLowestBidId = () => {
    if (!matrix.bids.length) return null;
    return matrix.bids.reduce((prev: MatrixBid, curr: MatrixBid) =>
      prev.adjustedTotal < curr.adjustedTotal ? prev : curr,
    ).id;
  };

  const lowestBidId = getLowestBidId();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to={`/projects/${projectId}/procurement/bid-packages`}
            className="p-2 hover:bg-[#111111]/[0.04] rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-[#718096]" />
          </Link>
          <div>
            <h1 className="text-2xl font-semibold text-white">
              {matrix.bidPackage.title}
            </h1>
            <p className="text-sm text-[#718096]">Bid Leveling Matrix</p>
          </div>
        </div>
      </div>

      <div className="bg-[#111111] rounded border border-[#1A1A1A] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-max">
          <thead>
            <tr>
              <th className="p-4 border-b border-r border-[#1A1A1A] bg-[#0A0A0A] font-medium text-[#E1E1E1] w-1/4 sticky left-0 z-10">
                Scope Items
              </th>
              {matrix.bids.map((bid: MatrixBid) => (
                <th
                  key={bid.id}
                  className="p-4 border-b border-[#1A1A1A] bg-[#0A0A0A] font-semibold text-white text-center min-w-[250px]"
                >
                  {bid.subcontractorName}
                  {bid.id === lowestBidId && (
                    <div className="mt-1 text-xs font-medium text-emerald-400 bg-emerald-950/20 border border-emerald-900/30 py-1 px-2 rounded-full inline-block">
                      Lowest Qualified
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A1A1A]">
            {/* Line Items */}
            {matrix.packageItems.map((item: MatrixItem) => (
              <tr key={item.id} className="hover:bg-[#111111]/[0.02]">
                <td className="p-4 border-r border-[#1A1A1A] bg-[#111111] sticky left-0 z-10">
                  <div className="font-medium text-white">
                    {item.description}
                  </div>
                  {item.estimatedQuantity && (
                    <div className="text-sm text-[#718096] mt-1">
                      Qty: {item.estimatedQuantity} {item.unit}
                    </div>
                  )}
                </td>
                {matrix.bids.map((bid: MatrixBid) => {
                  const bidItem = bid.items.find(
                    (i: MatrixBidItem) => i.bidPackageItemId === item.id,
                  );
                  const itemAdjustments = bid.adjustments.filter(
                    (a: MatrixAdjustment) => a.bidPackageItemId === item.id,
                  );

                  return (
                    <td key={`${bid.id}-${item.id}`} className="p-4 align-top">
                      {!bidItem ? (
                        <div className="text-[#4A5568] italic text-center">
                          No Price
                        </div>
                      ) : !bidItem.isIncluded ? (
                        <div className="text-rose-400 font-medium text-center line-through">
                          Excluded
                        </div>
                      ) : (
                        <div className="text-center font-medium text-white">
                          {formatCurrency(bidItem.amount)}
                        </div>
                      )}

                      {/* Line Item Adjustments (Plugs) */}
                      {itemAdjustments.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {itemAdjustments.map((adj: MatrixAdjustment) => (
                            <div
                              key={adj.id}
                              className="text-xs flex items-center justify-between text-amber-400 bg-amber-950/20 p-1.5 rounded border border-amber-900/30"
                            >
                              <span
                                className="truncate mr-2"
                                title={adj.reason}
                              >
                                {adj.reason}
                              </span>
                              <span className="font-medium">
                                +{formatCurrency(adj.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Add Plug Button / Form */}
                      {activePlugCell?.bidId === bid.id &&
                      activePlugCell?.itemId === item.id ? (
                        <div className="mt-2 p-2 border border-[#A68B5B]/30 bg-[#A68B5B]/5 rounded">
                          <input
                            type="number"
                            placeholder="Amount"
                            className="w-full mb-2 p-1.5 text-sm border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B]"
                            value={plugAmount}
                            onChange={(e) => setPlugAmount(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Reason"
                            className="w-full mb-2 p-1.5 text-sm border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B]"
                            value={plugReason}
                            onChange={(e) => setPlugReason(e.target.value)}
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setActivePlugCell(null)}
                              className="text-xs text-[#718096] hover:text-white transition-colors"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleAddPlug(bid.id, item.id)}
                              disabled={isAddingAdjustment}
                              className="text-xs bg-[#A68B5B] text-[#0A0A0A] font-semibold px-2 py-1 rounded hover:bg-[#A68B5B]/90 disabled:opacity-50 transition-all"
                            >
                              Save Plug
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() =>
                            setActivePlugCell({
                              bidId: bid.id,
                              itemId: item.id,
                            })
                          }
                          className="mt-2 w-full flex justify-center items-center gap-1 text-xs text-[#718096] hover:text-[#A68B5B] opacity-0 group-hover:opacity-100 hover:bg-[#111111]/[0.02] py-1 rounded transition-all"
                        >
                          <Plus className="w-3 h-3" /> Add Plug
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Raw Total */}
            <tr className="bg-[#0A0A0A] font-medium">
              <td className="p-4 border-r border-[#1A1A1A] sticky left-0 z-10 bg-[#0A0A0A] text-[#E1E1E1]">
                Raw Subtotal
              </td>
              {matrix.bids.map((bid: MatrixBid) => (
                <td
                  key={bid.id}
                  className="p-4 text-center text-white border-t-2 border-[#2A2A2A]"
                >
                  {formatCurrency(bid.totalAmount)}
                </td>
              ))}
            </tr>

            {/* General Adjustments */}
            <tr className="hover:bg-[#111111]/[0.02]">
              <td className="p-4 border-r border-[#1A1A1A] bg-[#111111] sticky left-0 z-10">
                <div className="font-medium text-white">
                  General Adjustments
                </div>
                <div className="text-xs text-[#718096] mt-1">
                  Global plugs not tied to a line item
                </div>
              </td>
              {matrix.bids.map((bid: MatrixBid) => {
                const generalAdjustments = bid.adjustments.filter(
                  (a: MatrixAdjustment) => !a.bidPackageItemId,
                );

                return (
                  <td key={bid.id} className="p-4 align-top">
                    {generalAdjustments.length > 0 && (
                      <div className="space-y-1 mb-2">
                        {generalAdjustments.map((adj: MatrixAdjustment) => (
                          <div
                            key={adj.id}
                            className="text-xs flex items-center justify-between text-amber-400 bg-amber-950/20 p-1.5 rounded border border-amber-900/30"
                          >
                            <span className="truncate mr-2" title={adj.reason}>
                              {adj.reason}
                            </span>
                            <span className="font-medium">
                              {adj.amount >= 0 ? "+" : ""}
                              {formatCurrency(adj.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {activePlugCell?.bidId === bid.id &&
                    !activePlugCell?.itemId ? (
                      <div className="p-2 border border-[#A68B5B]/30 bg-[#A68B5B]/5 rounded">
                        <input
                          type="number"
                          placeholder="Amount (+ or -)"
                          className="w-full mb-2 p-1.5 text-sm border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B]"
                          value={plugAmount}
                          onChange={(e) => setPlugAmount(e.target.value)}
                        />
                        <input
                          type="text"
                          placeholder="Reason"
                          className="w-full mb-2 p-1.5 text-sm border border-[#1A1A1A] bg-[#0A0A0A] text-white rounded outline-none focus:border-[#A68B5B]"
                          value={plugReason}
                          onChange={(e) => setPlugReason(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setActivePlugCell(null)}
                            className="text-xs text-[#718096] hover:text-white transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleAddPlug(bid.id, undefined)}
                            disabled={isAddingAdjustment}
                            className="text-xs bg-[#A68B5B] text-[#0A0A0A] font-semibold px-2 py-1 rounded hover:bg-[#A68B5B]/90 disabled:opacity-50 transition-all"
                          >
                            Save Plug
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() =>
                          setActivePlugCell({
                            bidId: bid.id,
                            itemId: undefined,
                          })
                        }
                        className="w-full flex justify-center items-center gap-1 text-xs text-[#718096] hover:text-[#A68B5B] hover:bg-[#111111]/[0.02] py-1 rounded transition-all"
                      >
                        <Plus className="w-3 h-3" /> Add General Plug
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Adjusted Total */}
            <tr className="bg-slate-900 text-white font-semibold text-lg">
              <td className="p-4 border-r border-slate-700 sticky left-0 z-10 bg-slate-900">
                Adjusted Total
                <div className="text-xs font-normal text-[#4A5568] mt-1 flex items-center gap-1">
                  <Info className="w-3 h-3" /> Apples-to-apples comparison
                </div>
              </td>
              {matrix.bids.map((bid: MatrixBid) => (
                <td
                  key={bid.id}
                  className={`p-4 text-center ${bid.id === lowestBidId ? "bg-emerald-900 text-emerald-300" : ""}`}
                >
                  {formatCurrency(bid.adjustedTotal)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
