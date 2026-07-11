import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";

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
    mutationFn: (newContact: Record<string, unknown>) =>
      api.post(`/directory/projects/${projectId}`, newContact),
    onSuccess: () => {
      onSuccess();
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(formData);
  };

  return {
    formData,
    setFormData,
    mutation,
    handleSubmit,
  };
}
