import { useState, useEffect } from "react";
import { Command } from "cmdk";
import {
  Search,
  Loader2,
  FolderKanban,
  CheckSquare,
  User as UserIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { searchApi, SearchResult } from "@/lib/api";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  // Debounce the query for the API
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Toggle the menu when ⌘K is pressed
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const { data, isLoading } = useQuery({
    queryKey: ["global-search", debouncedQuery],
    queryFn: () => searchApi.globalSearch(debouncedQuery),
    enabled: debouncedQuery.length > 0,
  });

  const results = data?.data?.data?.results;

  const handleSelect = (href: string) => {
    setOpen(false);
    setQuery("");
    navigate(href);
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "project":
        return <FolderKanban className="h-4 w-4 mr-3 text-[#A68B5B]" />;
      case "task":
        return <CheckSquare className="h-4 w-4 mr-3 text-[#718096]" />;
      case "user":
        return <UserIcon className="h-4 w-4 mr-3 text-[#718096]" />;
      default:
        return <Search className="h-4 w-4 mr-3 text-[#718096]" />;
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-between h-10 px-4 bg-[#111111] hover:bg-[#1A1A1A] border border-[#1A1A1A] text-[#718096] text-sm transition-colors rounded-none"
      >
        <div className="flex items-center">
          <Search className="h-4 w-4 mr-2 opacity-50" />
          <span>Search projects, tasks, users...</span>
        </div>
        <kbd className="hidden sm:inline-flex h-5 items-center gap-1 bg-[#1A1A1A] px-1.5 font-mono text-[10px] font-medium text-[#4A5568]">
          <span className="text-xs">⌘</span>K
        </kbd>
      </button>

      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Global Command Menu"
        className="fixed inset-0 z-50 bg-[#0A0A0A]/80 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="w-full max-w-2xl bg-[#111111] border border-[#1A1A1A] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center px-4 border-b border-[#1A1A1A]">
            <Search className="h-5 w-5 text-[#4A5568]" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              className="flex-1 h-14 bg-transparent border-none outline-none px-4 text-white placeholder-[#4A5568] text-lg"
              placeholder="What are you looking for?"
            />
            {isLoading && (
              <Loader2 className="h-5 w-5 text-[#A68B5B] animate-spin" />
            )}
            <button
              onClick={() => setOpen(false)}
              className="text-[#4A5568] hover:text-white text-xs tracking-widest uppercase ml-4"
            >
              ESC
            </button>
          </div>

          <Command.List className="max-h-[60vh] overflow-y-auto p-2 scrollbar-hide">
            <Command.Empty className="py-12 text-center text-sm text-[#4A5568]">
              {debouncedQuery.length > 0 && !isLoading
                ? "No results found."
                : "Type to start searching..."}
            </Command.Empty>

            {results?.projects && results.projects.length > 0 && (
              <Command.Group
                heading="Projects"
                className="text-xs font-medium text-[#4A5568] px-2 py-3 tracking-wider uppercase"
              >
                {results.projects.map((project: SearchResult) => (
                  <Command.Item
                    key={project.id}
                    onSelect={() => handleSelect(project.href)}
                    className="flex items-center px-3 py-3 text-sm text-white hover:bg-[#1A1A1A] aria-selected:bg-[#1A1A1A] aria-selected:text-[#A68B5B] cursor-pointer transition-colors"
                  >
                    {getIcon(project.type)}
                    <div className="flex flex-col flex-1">
                      <span className="font-medium">{project.title}</span>
                      {project.subtitle && (
                        <span className="text-xs text-[#718096] truncate">
                          {project.subtitle}
                        </span>
                      )}
                    </div>
                    {project.badge && (
                      <span className="ml-2 text-[10px] tracking-wider uppercase px-2 py-0.5 border border-[#3A3A3A] text-[#718096]">
                        {project.badge}
                      </span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results?.tasks && results.tasks.length > 0 && (
              <Command.Group
                heading="Tasks"
                className="text-xs font-medium text-[#4A5568] px-2 py-3 tracking-wider uppercase border-t border-[#1A1A1A]"
              >
                {results.tasks.map((task: SearchResult) => (
                  <Command.Item
                    key={task.id}
                    onSelect={() => handleSelect(task.href)}
                    className="flex items-center px-3 py-3 text-sm text-white hover:bg-[#1A1A1A] aria-selected:bg-[#1A1A1A] aria-selected:text-[#A68B5B] cursor-pointer transition-colors"
                  >
                    {getIcon(task.type)}
                    <div className="flex flex-col flex-1">
                      <span className="font-medium">{task.title}</span>
                      {task.subtitle && (
                        <span className="text-xs text-[#718096] truncate">
                          {task.subtitle}
                        </span>
                      )}
                    </div>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results?.users && results.users.length > 0 && (
              <Command.Group
                heading="Users"
                className="text-xs font-medium text-[#4A5568] px-2 py-3 tracking-wider uppercase border-t border-[#1A1A1A]"
              >
                {results.users.map((user: SearchResult) => (
                  <Command.Item
                    key={user.id}
                    onSelect={() => handleSelect(user.href)}
                    className="flex items-center px-3 py-3 text-sm text-white hover:bg-[#1A1A1A] aria-selected:bg-[#1A1A1A] aria-selected:text-[#A68B5B] cursor-pointer transition-colors"
                  >
                    {getIcon(user.type)}
                    <div className="flex flex-col flex-1">
                      <span className="font-medium">{user.title}</span>
                      {user.subtitle && (
                        <span className="text-xs text-[#718096] truncate">
                          {user.subtitle}
                        </span>
                      )}
                    </div>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </div>
      </Command.Dialog>
    </>
  );
}
