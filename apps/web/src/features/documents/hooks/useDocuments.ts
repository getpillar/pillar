import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { documentApi, projectsApi } from "@/lib/api";
import { documentKeys, projectKeys } from "@/lib/query-keys";
import type { ProjectDocument } from "@pillar/shared";

export function formatFileSize(bytes?: number | null) {
  if (!bytes) return "--";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  // eslint-disable-next-line security/detect-object-injection
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

export function useDocuments() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    routeProjectId || "",
  );
  const prevRouteRef = useRef(routeProjectId);
  const [currentFolder, setCurrentFolder] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<
    { id: string; name: string }[]
  >([]);
  const [search, setSearch] = useState("");
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  useEffect(() => {
    if (routeProjectId && routeProjectId !== prevRouteRef.current) {
      prevRouteRef.current = routeProjectId;
      setSelectedProjectId(routeProjectId);
      setCurrentFolder(null);
      setBreadcrumbs([]);
    }
  }, [routeProjectId]);

  const queryClient = useQueryClient();

  const { data: projectsData } = useQuery({
    queryKey: projectKeys.all,
    queryFn: () => projectsApi.list().then((res) => res.data),
  });

  const { data: docsData, isLoading } = useQuery({
    queryKey: documentKeys.list(selectedProjectId!, currentFolder?.id),
    queryFn: () =>
      documentApi
        .list(selectedProjectId, currentFolder?.id)
        .then((res) => res.data),
    enabled: !!selectedProjectId,
  });

  const projects = projectsData?.data?.items || [];
  const documents: ProjectDocument[] = docsData?.data || [];

  const handleNavigateToFolder = (folder: ProjectDocument) => {
    setBreadcrumbs([...breadcrumbs, { id: folder.id, name: folder.name }]);
    setCurrentFolder({ id: folder.id, name: folder.name });
  };

  const handleNavigateToBreadcrumb = (index: number) => {
    if (index === -1) {
      setBreadcrumbs([]);
      setCurrentFolder(null);
    } else {
      // eslint-disable-next-line security/detect-object-injection
      const target = breadcrumbs[index];
      setBreadcrumbs(breadcrumbs.slice(0, index + 1));
      setCurrentFolder(target);
    }
  };

  const handleOpenUploadModal = () => {
    setIsUploadModalOpen(true);
  };

  const handleUploadFileSubmit = async (formData: FormData) => {
    await documentApi.uploadFile(formData);
    await queryClient.invalidateQueries({
      queryKey: documentKeys.list(selectedProjectId!, currentFolder?.id),
    });
  };

  const handleDownloadFile = (doc: ProjectDocument) => {
    const downloadUrl = documentApi.getDownloadUrl(doc.id, doc.version);
    const a = window.document.createElement("a");
    a.href = downloadUrl;
    a.download = doc.name;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
  };

  const handleNewFolder = () => {
    const name = prompt("Enter folder name:");
    if (!name) return;
    documentApi
      .create({
        projectId: selectedProjectId!,
        folderId: currentFolder?.id || null,
        name,
        type: "folder",
        tags: [],
      })
      .then(() => {
        queryClient.invalidateQueries({
          queryKey: documentKeys.list(selectedProjectId!, currentFolder?.id),
        });
      });
  };

  const filteredDocs = documents.filter((doc) =>
    doc.name.toLowerCase().includes(search.toLowerCase()),
  );

  return {
    routeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    currentFolder,
    setCurrentFolder,
    breadcrumbs,
    setBreadcrumbs,
    search,
    setSearch,
    projects,
    documents,
    isLoading,
    filteredDocs,
    isUploadModalOpen,
    setIsUploadModalOpen,
    handleNavigateToFolder,
    handleNavigateToBreadcrumb,
    handleOpenUploadModal,
    handleUploadFileSubmit,
    handleDownloadFile,
    handleNewFolder,
  };
}
