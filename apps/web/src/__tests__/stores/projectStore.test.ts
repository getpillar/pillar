import { describe, it, expect, beforeEach } from "vitest";
import { useBreadcrumbStore } from "@/stores/useBreadcrumbStore";
import {
  usePillarAIChatStore,
  type PillarChatMessage,
} from "@/features/pillar-ai/stores/usePillarAIChatStore";

describe("Production Project Context & Breadcrumb Stores", () => {
  describe("useBreadcrumbStore", () => {
    beforeEach(() => {
      useBreadcrumbStore.setState({ entityNames: {} });
    });

    it("initializes with empty entityNames map", () => {
      expect(useBreadcrumbStore.getState().entityNames).toEqual({});
    });

    it("registers and updates human-readable entity names by UUID without clobbering existing entries", () => {
      const projId = "11111111-1111-1111-1111-111111111111";
      const vendorId = "22222222-2222-2222-2222-222222222222";

      useBreadcrumbStore.getState().setEntityName(projId, "Horizon Tower");
      useBreadcrumbStore.getState().setEntityName(vendorId, "Acme Concrete");

      expect(useBreadcrumbStore.getState().entityNames).toEqual({
        [projId]: "Horizon Tower",
        [vendorId]: "Acme Concrete",
      });

      useBreadcrumbStore
        .getState()
        .setEntityName(projId, "Horizon Tower Phase II");
      expect(useBreadcrumbStore.getState().entityNames).toEqual({
        [projId]: "Horizon Tower Phase II",
        [vendorId]: "Acme Concrete",
      });
    });
  });

  describe("usePillarAIChatStore", () => {
    beforeEach(() => {
      usePillarAIChatStore.setState({
        isOpen: false,
        isExpanded: false,
        activeProjectId: null,
        activeConversationId: null,
        conversations: [],
        isLoadingConversations: false,
        isLoadingHistory: false,
        messages: [],
        isThinking: false,
        thinkingStep: "Analyzing project data...",
      });
    });

    it("manages chat drawer state and preserves or overrides activeProjectId", () => {
      usePillarAIChatStore.getState().openChat("proj-1");
      expect(usePillarAIChatStore.getState().isOpen).toBe(true);
      expect(usePillarAIChatStore.getState().activeProjectId).toBe("proj-1");

      // Opening without projectId preserves existing activeProjectId
      usePillarAIChatStore.getState().closeChat();
      expect(usePillarAIChatStore.getState().isOpen).toBe(false);
      usePillarAIChatStore.getState().openChat();
      expect(usePillarAIChatStore.getState().isOpen).toBe(true);
      expect(usePillarAIChatStore.getState().activeProjectId).toBe("proj-1");

      // Toggle closes & toggles expansion
      usePillarAIChatStore.getState().toggleChat("proj-2");
      expect(usePillarAIChatStore.getState().isOpen).toBe(false);
      expect(usePillarAIChatStore.getState().activeProjectId).toBe("proj-2");

      usePillarAIChatStore.getState().toggleExpand();
      expect(usePillarAIChatStore.getState().isExpanded).toBe(true);
    });

    it("appends messages, updates only the last message, and resets conversation cleanly", () => {
      const msg1: PillarChatMessage = {
        id: "m1",
        role: "user",
        content: "Summarize schedule risks",
        timestamp: "2026-12-01T10:00:00Z",
        status: "complete",
      };
      const msg2: PillarChatMessage = {
        id: "m2",
        role: "assistant",
        content: "Thinking...",
        timestamp: "2026-12-01T10:00:01Z",
        status: "sending",
      };

      // Updating last message when empty is a safe no-op
      usePillarAIChatStore.getState().updateLastMessage({ content: "Ignored" });
      expect(usePillarAIChatStore.getState().messages).toHaveLength(0);

      usePillarAIChatStore.getState().addMessage(msg1);
      usePillarAIChatStore.getState().addMessage(msg2);
      usePillarAIChatStore.getState().updateLastMessage({
        content: "2 critical path delays detected",
        status: "complete",
      });

      const messages = usePillarAIChatStore.getState().messages;
      expect(messages).toHaveLength(2);
      expect(messages[0]?.content).toBe("Summarize schedule risks");
      expect(messages[1]?.content).toBe("2 critical path delays detected");
      expect(messages[1]?.status).toBe("complete");

      usePillarAIChatStore.getState().setActiveConversationId("conv-123");
      usePillarAIChatStore.getState().setIsThinking(true, "Querying CPM...");
      expect(usePillarAIChatStore.getState().isThinking).toBe(true);
      expect(usePillarAIChatStore.getState().thinkingStep).toBe(
        "Querying CPM...",
      );

      usePillarAIChatStore.getState().newConversation("proj-3");
      expect(usePillarAIChatStore.getState().activeConversationId).toBeNull();
      expect(usePillarAIChatStore.getState().messages).toEqual([]);
      expect(usePillarAIChatStore.getState().isThinking).toBe(false);
      expect(usePillarAIChatStore.getState().activeProjectId).toBe("proj-3");
    });
  });
});
