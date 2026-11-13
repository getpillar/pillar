import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CreateProjectContactInput } from "@pillar/shared";

export function useAddContact(projectId: string, onSuccess: () => void) {
  const [formData, setFormData] = useState({
    name: "",
    company: "",
    role: "",
    email: "",
    phone: "",
    address: "",
    isPrimary: false,
    notes: "",
  });

  const mutation = useMutation({
    mutationFn: (newContact: CreateProjectContactInput) =>
      api.post("/directory", {
        ...newContact,
        projectId: newContact.projectId || projectId,
      }),
    onSuccess: () => {
      onSuccess();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate({ ...formData, projectId });
  };

  return {
    formData,
    setFormData,
    mutation,
    handleSubmit,
  };
}
