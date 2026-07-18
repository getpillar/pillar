import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { documentApi, documentVersionApi } from "@/lib/api";
import { documentKeys } from "@/lib/query-keys";
import type {
  CreateDocumentVersionInput,
  CreateDocumentApprovalInput,
  UpdateDocumentApprovalInput,
} from "@pillar/shared";

export interface DocRow {
  id: string;
  name: string;
  type: string;
  version: number;
  lockedById?: string | null;
  lockedAt?: string | null;
  lockedBy?: { id: string; name: string } | null;
}

export interface VersionRow {
  id: string;
  versionNumber: number;
  fileName: string;
  changeNotes?: string | null;
  annotations?: unknown[];
  sizeBytes?: number | null;
  mimeType?: string | null;
  createdAt: string;
  uploader?: { id: string; name: string; avatarUrl?: string | null } | null;
}

export interface ApprovalRow {
  id: string;
  versionNumber: number;
  status: string;
  reviewerRole?: string | null;
  comments?: string | null;
  stampLabel?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  reviewer?: { id: string; name: string } | null;
  requester?: { id: string; name: string } | null;
}

export function useDocumentVersions() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateVersion, setShowCreateVersion] = useState(false);
  const [showRequestApproval, setShowRequestApproval] = useState(false);
  const [versionForm, setVersionForm] = useState({
    fileName: "",
    changeNotes: "",
  });
  const [approvalForm, setApprovalForm] = useState({
    versionNumber: 1,
    reviewerRole: "",
  });

  const docsQuery = useQuery({
    queryKey: documentKeys.docsForVersions(projectId!),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () => documentApi.list(projectId!).then((r: any) => r.data),
    enabled: !!projectId,
  });

  const versionsQuery = useQuery({
    queryKey: documentKeys.versions(selectedDocId!),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      documentVersionApi.listVersions(selectedDocId!).then((r: any) => r.data),
    enabled: !!selectedDocId,
  });

  const approvalsQuery = useQuery({
    queryKey: documentKeys.approvals(selectedDocId!),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      documentVersionApi.listApprovals(selectedDocId!).then((r: any) => r.data),
    enabled: !!selectedDocId,
  });

  const checkoutMut = useMutation({
    mutationFn: (docId: string) => documentVersionApi.checkout(docId),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.docsForVersions(projectId!),
      });
    },
  });

  const checkinMut = useMutation({
    mutationFn: (docId: string) => documentVersionApi.checkin(docId),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.docsForVersions(projectId!),
      });
    },
  });

  const createVersionMut = useMutation({
    mutationFn: (payload: CreateDocumentVersionInput) =>
      documentVersionApi.createVersion(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.versions(selectedDocId!) });
      qc.invalidateQueries({
        queryKey: documentKeys.docsForVersions(projectId!),
      });
      setShowCreateVersion(false);
      setVersionForm({ fileName: "", changeNotes: "" });
    },
  });

  const createApprovalMut = useMutation({
    mutationFn: (payload: CreateDocumentApprovalInput) =>
      documentVersionApi.createApproval(payload),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.approvals(selectedDocId!),
      });
      setShowRequestApproval(false);
      setApprovalForm({ versionNumber: 1, reviewerRole: "" });
    },
  });

  const updateApprovalMut = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateDocumentApprovalInput;
    }) => documentVersionApi.updateApproval(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: documentKeys.approvals(selectedDocId!),
      });
    },
  });

  const deleteVersionMut = useMutation({
    mutationFn: (id: string) => documentVersionApi.deleteVersion(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: documentKeys.versions(selectedDocId!) });
    },
  });

  const allDocs: DocRow[] = (docsQuery.data?.data ?? []).filter(
    (d: DocRow) => d.type !== "folder",
  );
  const docs = searchTerm.trim()
    ? allDocs.filter((d) =>
        d.name.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    : allDocs;
  const selectedDoc = allDocs.find((d) => d.id === selectedDocId);
  const versions: VersionRow[] = versionsQuery.data?.data ?? [];
  const approvals: ApprovalRow[] = approvalsQuery.data?.data ?? [];

  return {
    versionsQuery,
    approvalsQuery,
    projectId,
    selectedDocId,
    setSelectedDocId,
    searchTerm,
    setSearchTerm,
    showCreateVersion,
    setShowCreateVersion,
    showRequestApproval,
    setShowRequestApproval,
    versionForm,
    setVersionForm,
    approvalForm,
    setApprovalForm,
    docsQuery,
    checkoutMut,
    checkinMut,
    createVersionMut,
    createApprovalMut,
    updateApprovalMut,
    deleteVersionMut,
    docs,
    selectedDoc,
    versions,
    approvals,
  };
}
