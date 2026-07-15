import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { propertiesApi } from "@/lib/api/properties.api";
import type {
  CreateTowerInput,
  CreateFloorInput,
  CreateUnitInput,
} from "@pillar/shared";

export const propertyKeys = {
  all: ["properties"] as const,
  towers: (projectId: string) =>
    [...propertyKeys.all, "towers", projectId] as const,
  tower: (towerId: string) => [...propertyKeys.all, "tower", towerId] as const,
  floors: (towerId: string) =>
    [...propertyKeys.all, "floors", towerId] as const,
  units: (floorId: string) => [...propertyKeys.all, "units", floorId] as const,
  availability: (projectId: string) =>
    [...propertyKeys.all, "availability", projectId] as const,
};

export function useTowers(projectId: string) {
  return useQuery({
    queryKey: propertyKeys.towers(projectId),
    queryFn: () => propertiesApi.getTowers(projectId),
    enabled: !!projectId,
  });
}

export function useAvailabilityMatrix(projectId: string) {
  return useQuery({
    queryKey: propertyKeys.availability(projectId),
    queryFn: () => propertiesApi.getProjectUnitsAvailability(projectId),
    enabled: !!projectId,
  });
}

export function useCreateTower() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      projectId,
      data,
    }: {
      projectId: string;
      data: CreateTowerInput;
    }) => propertiesApi.createTower(projectId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: propertyKeys.towers(variables.projectId),
      });
    },
  });
}

export function useGenerateTower() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      projectId,
      data,
    }: {
      projectId: string;
      data: import("@pillar/shared").GenerateTowerInput;
    }) => propertiesApi.generateTower(projectId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: propertyKeys.towers(variables.projectId),
      });
      queryClient.invalidateQueries({
        queryKey: propertyKeys.availability(variables.projectId),
      });
    },
  });
}

export function useCreateFloor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      towerId,
      data,
    }: {
      towerId: string;
      data: CreateFloorInput;
    }) => propertiesApi.createFloor(towerId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: propertyKeys.tower(variables.towerId),
      });
      queryClient.invalidateQueries({
        queryKey: propertyKeys.floors(variables.towerId),
      });
    },
  });
}

export function useCreateUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      floorId,
      data,
    }: {
      floorId: string;
      data: CreateUnitInput;
    }) => propertiesApi.createUnit(floorId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: propertyKeys.units(variables.floorId),
      });
    },
  });
}
