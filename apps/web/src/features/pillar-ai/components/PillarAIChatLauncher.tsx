import { useEffect } from "react";
import { Sparkles } from "lucide-react";
import { usePillarAIChatStore } from "../stores/usePillarAIChatStore";
import { usePillarAIServiceStatus } from "../hooks/usePillarAIServiceStatus";

interface PillarAIChatLauncherProps {
  projectId?: string;
}

export function PillarAIChatLauncher({ projectId }: PillarAIChatLauncherProps) {
  const { isOpen, toggleChat } = usePillarAIChatStore();
  const { isAvailable, isDegraded } = usePillarAIServiceStatus();

  // Register global keyboard shortcut: Ctrl+Shift+A or Cmd+Shift+A
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (e.key === "A" || e.key === "a")
      ) {
        e.preventDefault();
        toggleChat(projectId);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleChat, projectId]);

  if (isOpen) return null;

  const statusTooltip = isAvailable
    ? "Open PillarAI Assistant (Ctrl+Shift+A)"
    : isDegraded
      ? "PillarAI Degraded — Core app unaffected (Ctrl+Shift+A)"
      : "PillarAI Offline — Core app unaffected (Ctrl+Shift+A)";

  return (
    <button
      onClick={() => toggleChat(projectId)}
      className="fixed bottom-6 right-6 z-40 group flex items-center gap-2.5 px-3.5 py-2.5 rounded-full bg-gradient-to-r from-[#17140E] via-[#121212] to-[#17140E] border border-[#A68B5B]/40 hover:border-[#A68B5B] text-zinc-100 hover:text-white shadow-xl shadow-black/60 hover:shadow-[#A68B5B]/10 transition-all duration-300 active:scale-95 focus:outline-none"
      title={statusTooltip}
      aria-label="Open PillarAI Assistant"
    >
      <div className="relative flex items-center justify-center">
        <div className="h-6 w-6 rounded-full bg-[#A68B5B]/20 flex items-center justify-center">
          <Sparkles className="h-3.5 w-3.5 text-[#A68B5B] group-hover:scale-110 transition-transform" />
        </div>
        <span
          className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ${
            isAvailable
              ? "bg-emerald-500 animate-pulse"
              : isDegraded
                ? "bg-amber-400"
                : "bg-zinc-500"
          }`}
        />
      </div>

      <span className="text-xs font-semibold tracking-tight text-zinc-200 group-hover:text-white">
        Ask PillarAI
      </span>

      <span className="hidden md:inline-flex items-center text-[10px] font-mono text-[#A68B5B]/80 px-1 py-0.5 bg-[#A68B5B]/10 border border-[#A68B5B]/20 rounded">
        Ctrl+Shift+A
      </span>
    </button>
  );
}
