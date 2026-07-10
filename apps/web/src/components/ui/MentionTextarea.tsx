import React, { useState, useRef, KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

interface MentionTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  projectId: string;
}

export function MentionTextarea({
  projectId,
  value,
  defaultValue,
  onChange,
  className,
  ...props
}: MentionTextareaProps) {
  const [internalValue, setInternalValue] = useState(defaultValue || "");
  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : internalValue;
  const [mentionState, setMentionState] = useState<{
    active: boolean;
    query: string;
    cursorIndex: number;
    startIndex: number;
    selectedIndex: number;
  }>({
    active: false,
    query: "",
    cursorIndex: 0,
    startIndex: 0,
    selectedIndex: 0,
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Fetch project contacts
  const { data } = useQuery({
    queryKey: ["directory", projectId],
    queryFn: () =>
      api.get(`/directory/projects/${projectId}`).then((res) => res.data),
    enabled: mentionState.active && !!projectId,
  });

  const contacts = data?.data || [];
  const filteredContacts = contacts.filter(
    (c: { id: string; name: string; email?: string }) =>
      c.name.toLowerCase().includes(mentionState.query.toLowerCase()),
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!mentionState.active) return;

    if (e.key === "Escape") {
      setMentionState((prev) => ({ ...prev, active: false }));
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setMentionState((prev) => ({
        ...prev,
        selectedIndex: Math.min(
          prev.selectedIndex + 1,
          filteredContacts.length - 1,
        ),
      }));
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setMentionState((prev) => ({
        ...prev,
        selectedIndex: Math.max(prev.selectedIndex - 1, 0),
      }));
      return;
    }

    if (e.key === "Enter" && filteredContacts[mentionState.selectedIndex]) {
      e.preventDefault();
      insertMention(filteredContacts[mentionState.selectedIndex]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!isControlled) {
      setInternalValue(e.target.value);
    }
    if (onChange) onChange(e);

    const val = e.target.value;
    const selectionStart = e.target.selectionStart;

    // Check if we are currently typing a mention
    const textBeforeCursor = val.slice(0, selectionStart);
    // Matches "@" followed by non-whitespace characters
    const match = textBeforeCursor.match(/(?:^|\s)@([^\s]*)$/);

    if (match) {
      setMentionState({
        active: true,
        query: match[1],
        cursorIndex: selectionStart,
        startIndex: selectionStart - match[1].length - 1, // index of '@'
        selectedIndex: 0, // reset selection when query changes
      });
    } else {
      setMentionState((prev) =>
        prev.active ? { ...prev, active: false } : prev,
      );
    }
  };

  const insertMention = (user: { id: string; name: string }) => {
    if (!textareaRef.current) return;

    const val = (currentValue as string) || "";
    const mentionText = `@[${user.name}](${user.id}) `;

    const newValue =
      val.slice(0, mentionState.startIndex) +
      mentionText +
      val.slice(mentionState.cursorIndex);

    if (!isControlled) {
      setInternalValue(newValue);
    }

    // Create a synthetic event to trigger onChange
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    nativeInputValueSetter?.call(textareaRef.current, newValue);

    const ev2 = new Event("input", { bubbles: true });
    textareaRef.current.dispatchEvent(ev2);

    setMentionState((prev) => ({ ...prev, active: false }));

    // Focus back and set cursor
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const newCursorPos = mentionState.startIndex + mentionText.length;
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  return (
    <div className="relative w-full">
      <textarea
        ref={textareaRef}
        value={currentValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        className={className}
        {...props}
      />

      {mentionState.active && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-[#111111] border border-[#2A2A2A] rounded shadow-lg overflow-hidden max-h-48 overflow-y-auto">
          {filteredContacts.length === 0 ? (
            <div className="p-3 text-xs text-[#4A5568]">
              No members found matching "{mentionState.query}"
            </div>
          ) : (
            filteredContacts.map(
              (
                c: { id: string; name: string; email?: string },
                idx: number,
              ) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => insertMention(c)}
                  className={`w-full text-left px-4 py-2.5 text-sm transition-colors border-b border-[#2A2A2A] last:border-0 flex flex-col ${
                    idx === mentionState.selectedIndex
                      ? "bg-[#1A1A1A] border-l-2 border-l-[#A68B5B]"
                      : "bg-[#111111] hover:bg-[#1A1A1A]"
                  }`}
                >
                  <span
                    className={`font-medium ${idx === mentionState.selectedIndex ? "text-white" : "text-[#E1E1E1]"}`}
                  >
                    {c.name}
                  </span>
                  <span className="text-xs text-[#4A5568]">
                    {c.email ||
                      (c as Record<string, string>).role ||
                      (c as Record<string, string>).type}
                  </span>
                </button>
              ),
            )
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Utility to render text that contains mentions, highlighting the mentioned names.
 */
export function renderTextWithMentions(text: string) {
  if (!text) return null;
  // Regex to match @[Name](userId)
  const regex = /@\[(.*?)\]\((.*?)\)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Push the text before the match
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    // Push the formatted mention
    parts.push(
      <span
        key={match.index}
        className="text-[#A68B5B] font-medium bg-[#A68B5B]/10 px-1 rounded"
      >
        @{match[1]}
      </span>,
    );
    lastIndex = regex.lastIndex;
  }

  // Push the remaining text
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}
