import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import type { Annotation } from "@/features/documents/components/PhotoMarkupTool";

export interface PhotoItem {
  id: string;
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  category?: string;
  createdAt?: string;
  takenAt?: string;
  uploadedBy?: { name: string };
  annotations?: Annotation[];
}

export interface CategoryStat {
  category: string;
  count: number;
}

export const categoryColors: Record<string, string> = {
  progress: "bg-blue-100 text-[#8E7548]",
  issue: "bg-red-100 text-red-400",
  safety: "bg-amber-100 text-amber-400",
  completion: "bg-green-950/20 text-green-400",
  before: "bg-[#1A1A1A] text-[#E1E1E1]",
  after: "bg-purple-100 text-purple-700",
  general: "bg-[#1A1A1A] text-[#E1E1E1]",
};

export function usePhotoGallery() {
  const { projectId } = useParams<{ projectId: string }>();
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoItem | null>(null);
  const [isMarkupMode, setIsMarkupMode] = useState(false);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: documentKeys.photos(projectId!, selectedCategory),
    queryFn: () =>
      api.get(`/photos/projects/${projectId}`, {
        params: { category: selectedCategory || undefined },
      }),
    enabled: !!projectId,
  });

  const { data: statsData } = useQuery({
    queryKey: documentKeys.photoStats(projectId!),
    queryFn: () => api.get(`/photos/projects/${projectId}/stats`),
    enabled: !!projectId,
  });

  const updateAnnotationsMutation = useMutation({
    mutationFn: async ({
      photoId,
      annotations,
    }: {
      photoId: string;
      annotations: Annotation[];
    }) => {
      const response = await api.patch(`/photos/${photoId}`, { annotations });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: documentKeys.photos(projectId!),
      });
      setIsMarkupMode(false);
    },
  });

  const handleSaveMarkup = (annotations: Annotation[]) => {
    if (selectedPhoto) {
      updateAnnotationsMutation.mutate({
        photoId: selectedPhoto.id,
        annotations,
      });
      setSelectedPhoto({ ...selectedPhoto, annotations });
    }
  };

  const photos = data?.data?.data?.items || [];
  const stats = statsData?.data?.data || { total: 0, byCategory: [] };

  return {
    projectId,
    selectedCategory,
    setSelectedCategory,
    viewMode,
    setViewMode,
    selectedPhoto,
    setSelectedPhoto,
    isMarkupMode,
    setIsMarkupMode,
    isLoading,
    photos,
    stats,
    handleSaveMarkup,
    updateAnnotationsMutation,
  };
}
