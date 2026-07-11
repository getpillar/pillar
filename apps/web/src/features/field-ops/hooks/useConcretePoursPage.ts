import { useState } from "react";
import { useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  useConcretePours as useConcretePoursApi,
  useCreateConcretePour,
  useUpdateConcretePour,
  type ConcretePour,
} from "@/lib/api";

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

export function useConcretePoursPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedPourId, setSelectedPourId] = useState<string | null>(null);

  const { data: pours, isLoading } = useConcretePoursApi(projectId!);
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

  return {
    selectedPourId,
    projectId,
    isDialogOpen,
    setIsDialogOpen,
    pours,
    isLoading,
    register,
    handleSubmit,
    errors,
    isSubmitting,
    handleOpenDialog,
    onSubmit,
  };
}
