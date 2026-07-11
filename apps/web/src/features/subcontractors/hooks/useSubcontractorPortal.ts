import { useState } from "react";

export interface SubProfile {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  trade: string;
}

export interface SubTask {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  progressPercent: number;
  dueDate?: string;
  project: { id: string; name: string };
}

const API_BASE = "/api/v1";

export function useSubcontractorPortal() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [token, setToken] = useState("");
  const [profile, setProfile] = useState<SubProfile | null>(null);
  const [tasks, setTasks] = useState<SubTask[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [email, setEmail] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [inFlightUpdates, setInFlightUpdates] = useState<
    Record<string, boolean>
  >({});

  const handleLogin = async () => {
    setIsLoading(true);
    setLoginError("");
    try {
      const res = await fetch(`${API_BASE}/sub-portal/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Use the actual tenantId entered by the user
        body: JSON.stringify({ email, accessToken, tenantId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoginError(data.error?.message || "Login failed");
        return;
      }
      setToken(data.data.token);
      setProfile(data.data.subcontractor);
      setIsLoggedIn(true);
      await fetchTasks(data.data.token);
    } catch {
      setLoginError("Connection error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTasks = async (authToken: string) => {
    try {
      const res = await fetch(`${API_BASE}/sub-portal/tasks`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) setTasks(data.data);
    } catch {
      // Silently handle
    }
  };

  const updateProgressLocal = (taskId: string, progressPercent: number) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, progressPercent } : t)),
    );
  };

  const commitProgressUpdate = async (
    taskId: string,
    progressPercent: number,
  ) => {
    // Prevent overlapping updates for the same task
    // eslint-disable-next-line security/detect-object-injection
    if (inFlightUpdates[taskId]) return;

    setInFlightUpdates((prev) => ({ ...prev, [taskId]: true }));
    try {
      const res = await fetch(`${API_BASE}/sub-portal/tasks/${taskId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ progressPercent }),
      });
      if (res.ok) {
        // Option: we could refetchTasks(token) here if we wanted the definitive server state
        // but since we rely on optimistic updates for slider snappiness, doing nothing is fine.
      }
    } catch {
      // Revert if error? For now, do nothing on failure.
    } finally {
      setInFlightUpdates((prev) => ({ ...prev, [taskId]: false }));
    }
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setToken("");
    setProfile(null);
    setTasks([]);
  };

  return {
    isLoggedIn,
    profile,
    tasks,
    tenantId,
    setTenantId,
    email,
    setEmail,
    accessToken,
    setAccessToken,
    loginError,
    isLoading,
    inFlightUpdates,
    handleLogin,
    handleLogout,
    updateProgressLocal,
    commitProgressUpdate,
  };
}
