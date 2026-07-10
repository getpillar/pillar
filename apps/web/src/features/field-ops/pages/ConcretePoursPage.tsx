import { useState } from "react";
import { useParams } from "react-router-dom";
import {
  useConcretePours,
  useCreateConcretePour,
  useUpdateConcretePour,
  type ConcretePour,
} from "@/lib/api";
import { format } from "date-fns";
import { Plus, Edit2, Truck, Thermometer, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { useForm } from "react-hook-form";

const pourSchema = z.object({
  ticketNumber: z.string().min(1, "Ticket Number is required"),
  supplier: z.string().min(1, "Supplier is required"),
  mixDesign: z.string().min(1, "Mix Design is required"),
  volume: z.coerce.number().min(0.1, "Volume must be greater than 0"),
  unit: z.string().default("CY"),
  slump: z.coerce.number().optional().nullable(),
  airContent: z.coerce.number().optional().nullable(),
  temperature: z.coerce.number().optional().nullable(),
  location: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  dispatchTime: z.string().optional().nullable(),
  arrivalTime: z.string().optional().nullable(),
  pourStartTime: z.string().optional().nullable(),
  finishTime: z.string().optional().nullable(),
});

type PourFormValues = z.infer<typeof pourSchema>;

export function ConcretePoursPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedPourId, setSelectedPourId] = useState<string | null>(null);

  const { data: pours, isLoading } = useConcretePours(projectId!);
  const createPour = useCreateConcretePour(projectId!);
  const updatePour = useUpdateConcretePour(projectId!);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PourFormValues>({
    defaultValues: {
      unit: "CY",
    },
  });

  const handleOpenDialog = (pour?: ConcretePour) => {
    if (pour) {
      setSelectedPourId(pour.id);
      reset({
        ticketNumber: pour.ticketNumber,
        supplier: pour.supplier,
        mixDesign: pour.mixDesign,
        volume: Number(pour.volume),
        unit: pour.unit,
        slump: pour.slump ? Number(pour.slump) : null,
        airContent: pour.airContent ? Number(pour.airContent) : null,
        temperature: pour.temperature ? Number(pour.temperature) : null,
        location: pour.location || "",
        notes: pour.notes,
        dispatchTime: pour.dispatchTime
          ? new Date(pour.dispatchTime).toISOString().slice(0, 16)
          : null,
        arrivalTime: pour.arrivalTime
          ? new Date(pour.arrivalTime).toISOString().slice(0, 16)
          : null,
        pourStartTime: pour.pourStartTime
          ? new Date(pour.pourStartTime).toISOString().slice(0, 16)
          : null,
        finishTime: pour.finishTime
          ? new Date(pour.finishTime).toISOString().slice(0, 16)
          : null,
      });
    } else {
      setSelectedPourId(null);
      reset({
        ticketNumber: "",
        supplier: "",
        mixDesign: "",
        volume: 0,
        unit: "CY",
        slump: null,
        airContent: null,
        temperature: null,
        location: "",
        notes: "",
        dispatchTime: "",
        arrivalTime: "",
        pourStartTime: "",
        finishTime: "",
      });
    }
    setIsDialogOpen(true);
  };

  const onSubmit = async (data: PourFormValues) => {
    // Validate manually since zod resolver is not installed
    const result = pourSchema.safeParse(data);
    if (!result.success) {
      toast.error(result.error.errors[0].message);
      return;
    }
    const validData = result.data;

    try {
      if (selectedPourId) {
        await updatePour.mutateAsync({
          pourId: selectedPourId,
          data: {
            ...validData,
            dispatchTime: validData.dispatchTime
              ? new Date(validData.dispatchTime).toISOString()
              : null,
            arrivalTime: validData.arrivalTime
              ? new Date(validData.arrivalTime).toISOString()
              : null,
            pourStartTime: validData.pourStartTime
              ? new Date(validData.pourStartTime).toISOString()
              : null,
            finishTime: validData.finishTime
              ? new Date(validData.finishTime).toISOString()
              : null,
          },
        });
        toast.success("Concrete pour updated successfully");
      } else {
        await createPour.mutateAsync({
          ...validData,
          dispatchTime: validData.dispatchTime
            ? new Date(validData.dispatchTime).toISOString()
            : null,
          arrivalTime: validData.arrivalTime
            ? new Date(validData.arrivalTime).toISOString()
            : null,
          pourStartTime: validData.pourStartTime
            ? new Date(validData.pourStartTime).toISOString()
            : null,
          finishTime: validData.finishTime
            ? new Date(validData.finishTime).toISOString()
            : null,
        });
        toast.success("Concrete pour logged successfully");
      }
      setIsDialogOpen(false);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save concrete pour",
      );
    }
  };

  if (isLoading) {
    return <div className="p-8">Loading concrete pours...</div>;
  }

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white dark:text-white">
            Concrete Pour Tickets
          </h1>
          <p className="text-[#718096] dark:text-[#4A5568]">
            Track concrete deliveries, mix designs, and QC metrics.
          </p>
        </div>
        <button
          onClick={() => handleOpenDialog()}
          className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none ring-offset-background bg-[#A68B5B] text-white hover:bg-[#A68B5B]/90 h-10 py-2 px-4"
        >
          <Plus className="mr-2 h-4 w-4" />
          Log Pour
        </button>
      </div>

      <div className="rounded border border-[#1A1A1A] dark:border-slate-800 bg-[#111111] dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-[#1A1A1A] dark:border-slate-800">
          <h3 className="text-lg font-semibold text-white dark:text-white">
            Pour Log
          </h3>
          <p className="text-sm text-[#718096] dark:text-[#4A5568]">
            Recent concrete deliveries and placements
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0A0A0A] dark:bg-slate-800/50 text-[#718096] dark:text-[#4A5568] font-medium">
              <tr>
                <th className="px-6 py-3">Ticket #</th>
                <th className="px-6 py-3">Supplier</th>
                <th className="px-6 py-3">Mix Design</th>
                <th className="px-6 py-3">Volume</th>
                <th className="px-6 py-3">Location</th>
                <th className="px-6 py-3">QC Data</th>
                <th className="px-6 py-3">Pour Date</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1A1A] dark:divide-slate-800">
              {pours?.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-8 text-center text-[#718096]"
                  >
                    No concrete pours logged yet.
                  </td>
                </tr>
              )}
              {pours?.map((pour) => (
                <tr
                  key={pour.id}
                  className="hover:bg-[#0A0A0A] dark:hover:bg-slate-800/50"
                >
                  <td className="px-6 py-4 font-medium text-white dark:text-white">
                    {pour.ticketNumber}
                  </td>
                  <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                    {pour.supplier}
                  </td>
                  <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                    {pour.mixDesign}
                  </td>
                  <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                    {pour.volume} {pour.unit}
                  </td>
                  <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                    {pour.location || "-"}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col gap-1 text-xs text-[#718096] dark:text-[#4A5568]">
                      {pour.slump && <span>Slump: {pour.slump}"</span>}
                      {pour.airContent && <span>Air: {pour.airContent}%</span>}
                      {pour.temperature && (
                        <span>Temp: {pour.temperature}°F</span>
                      )}
                      {!pour.slump && !pour.airContent && !pour.temperature && (
                        <span>No data</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                    {pour.pourStartTime
                      ? format(
                          new Date(pour.pourStartTime),
                          "MMM d, yyyy h:mm a",
                        )
                      : "-"}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => handleOpenDialog(pour)}
                      className="p-2 text-[#718096] hover:text-[#A68B5B] hover:bg-blue-950/40 dark:hover:bg-blue-900/50 rounded-md transition-colors"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-[#111111] dark:bg-slate-900 rounded shadow-lg w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-[#1A1A1A] dark:border-slate-800">
              <h2 className="text-xl font-semibold text-white dark:text-white">
                {selectedPourId ? "Edit Pour Ticket" : "Log New Pour Ticket"}
              </h2>
              <button
                onClick={() => setIsDialogOpen(false)}
                className="text-[#718096] hover:text-[#E1E1E1] dark:hover:text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              <form
                id="pour-form"
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-6"
              >
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                      Ticket Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      {...register("ticketNumber")}
                      className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm placeholder:text-[#4A5568] focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      placeholder="e.g., TKT-10294"
                    />
                    {errors.ticketNumber && (
                      <p className="text-xs text-red-500">
                        {errors.ticketNumber.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                      Supplier <span className="text-red-500">*</span>
                    </label>
                    <input
                      {...register("supplier")}
                      className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm placeholder:text-[#4A5568] focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      placeholder="e.g., CEMEX"
                    />
                    {errors.supplier && (
                      <p className="text-xs text-red-500">
                        {errors.supplier.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                      Mix Design <span className="text-red-500">*</span>
                    </label>
                    <input
                      {...register("mixDesign")}
                      className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm placeholder:text-[#4A5568] focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      placeholder="e.g., 4000 PSI, 3/4 Agg"
                    />
                    {errors.mixDesign && (
                      <p className="text-xs text-red-500">
                        {errors.mixDesign.message}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Volume <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        {...register("volume")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                      {errors.volume && (
                        <p className="text-xs text-red-500">
                          {errors.volume.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Unit
                      </label>
                      <input
                        {...register("unit")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="col-span-2 space-y-2">
                    <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                      Placement Location
                    </label>
                    <input
                      {...register("location")}
                      className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm placeholder:text-[#4A5568] focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      placeholder="e.g., Foundation Grid A1-B3"
                    />
                  </div>
                </div>

                <div className="border-t border-[#1A1A1A] dark:border-slate-800 pt-4">
                  <h3 className="font-medium mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <Thermometer className="h-4 w-4" /> Quality Control (Field
                    Testing)
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Slump (inches)
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        {...register("slump")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Air Content (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        {...register("airContent")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Temperature (°F)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        {...register("temperature")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#1A1A1A] dark:border-slate-800 pt-4">
                  <h3 className="font-medium mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <Truck className="h-4 w-4" /> Timestamps
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Dispatch Time
                      </label>
                      <input
                        type="datetime-local"
                        {...register("dispatchTime")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Arrival Time
                      </label>
                      <input
                        type="datetime-local"
                        {...register("arrivalTime")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Pour Start Time
                      </label>
                      <input
                        type="datetime-local"
                        {...register("pourStartTime")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                        Finish Time
                      </label>
                      <input
                        type="datetime-local"
                        {...register("finishTime")}
                        className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-[#E1E1E1] dark:text-slate-300">
                    Notes
                  </label>
                  <textarea
                    {...register("notes")}
                    className="flex min-h-[80px] w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm placeholder:text-[#4A5568] focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                    placeholder="Any issues or additional information..."
                  />
                </div>
              </form>
            </div>
            <div className="p-6 border-t border-[#1A1A1A] dark:border-slate-800 flex justify-end gap-3 bg-[#0A0A0A] dark:bg-slate-800/50 rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsDialogOpen(false)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-md text-[#E1E1E1] dark:text-slate-200 hover:bg-[#1A1A1A] dark:hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                Cancel
              </button>
              <button
                form="pour-form"
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-[#A68B5B] text-white rounded-md hover:bg-[#A68B5B]/90 transition-colors text-sm font-medium disabled:opacity-50"
              >
                {isSubmitting
                  ? "Saving..."
                  : selectedPourId
                    ? "Update Pour"
                    : "Save Pour"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
