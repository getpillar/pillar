import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getMeetings,
  updateMeeting,
  deleteMeeting,
  publishMeeting,
  deleteActionItem,
} from "@/modules/projects/services/meeting-minutes.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  const mockDb = {
    project: {
      findFirst: vi.fn(),
    },
    meetingMinutes: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
    },
    meetingActionItem: {
      updateMany: vi.fn(),
    },
  };
  return {
    Prisma: {},
    prisma: mockDb,
    runInTransaction: vi.fn(
      async (cb: (tx: typeof mockDb) => Promise<unknown>) => cb(mockDb),
    ),
  };
});

describe("Meeting Minutes Service", () => {
  const tenantId = "tenant-mtg-1";
  const projectId = "proj-mtg-1";
  const meetingId = "mtg-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getMeetings", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getMeetings(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("filters deletedAt: null and returns paginated meetings with meta", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.meetingMinutes.findMany).mockResolvedValue([
        { id: meetingId, title: "OAC #1" },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.meetingMinutes.findMany>
      >);
      vi.mocked(prisma.meetingMinutes.count).mockResolvedValue(12);

      const result = await getMeetings(projectId, tenantId, {
        page: 2,
        limit: 5,
      });

      expect(prisma.meetingMinutes.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId, tenantId, deletedAt: null },
          skip: 5,
          take: 5,
          include: expect.objectContaining({
            _count: { select: { actionItems: { where: { deletedAt: null } } } },
          }),
        }),
      );
      expect(result).toEqual({
        data: {
          items: [{ id: meetingId, title: "OAC #1" }],
          meta: { page: 2, limit: 5, total: 12, totalPages: 3 },
        },
      });
    });
  });

  describe("updateMeeting", () => {
    it("strips status override and enforces deletedAt: null", async () => {
      vi.mocked(prisma.meetingMinutes.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.meetingMinutes.findFirst).mockResolvedValue({
        id: meetingId,
        title: "Updated Title",
        status: "draft",
      } as unknown as Awaited<
        ReturnType<typeof prisma.meetingMinutes.findFirst>
      >);

      await updateMeeting(meetingId, tenantId, {
        title: "Updated Title",
        status: "published",
        tenantId: "evil-tenant",
      });

      expect(prisma.meetingMinutes.updateMany).toHaveBeenCalledWith({
        where: { id: meetingId, tenantId, deletedAt: null },
        data: { title: "Updated Title" },
      });
    });
  });

  describe("deleteMeeting", () => {
    it("soft-deletes meeting and cascades deletedAt to action items atomically", async () => {
      vi.mocked(prisma.meetingMinutes.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.meetingActionItem.updateMany).mockResolvedValue({
        count: 3,
      });

      const result = await deleteMeeting(meetingId, tenantId);

      expect(prisma.meetingMinutes.updateMany).toHaveBeenCalledWith({
        where: { id: meetingId, tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.meetingActionItem.updateMany).toHaveBeenCalledWith({
        where: { meetingId, tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result).toEqual({ data: true });
    });
  });

  describe("publishMeeting", () => {
    it("returns NOT_FOUND when meeting is missing or soft-deleted", async () => {
      vi.mocked(prisma.meetingMinutes.findFirst).mockResolvedValue(null);

      const result = await publishMeeting(meetingId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.meetingMinutes.updateMany).not.toHaveBeenCalled();
    });

    it("returns INVALID_STATE when meeting is already published", async () => {
      vi.mocked(prisma.meetingMinutes.findFirst).mockResolvedValue({
        id: meetingId,
        status: "published",
      } as unknown as Awaited<
        ReturnType<typeof prisma.meetingMinutes.findFirst>
      >);

      const result = await publishMeeting(meetingId, tenantId);

      expect(result).toEqual({
        error: "INVALID_STATE",
        message: "Only draft meetings can be published",
      });
      expect(prisma.meetingMinutes.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("deleteActionItem", () => {
    it("soft-deletes action item instead of hard-deleting", async () => {
      vi.mocked(prisma.meetingMinutes.findFirst).mockResolvedValue({
        id: meetingId,
      } as unknown as Awaited<
        ReturnType<typeof prisma.meetingMinutes.findFirst>
      >);
      vi.mocked(prisma.meetingActionItem.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await deleteActionItem("act-item-1", meetingId, tenantId);

      expect(prisma.meetingActionItem.updateMany).toHaveBeenCalledWith({
        where: { id: "act-item-1", meetingId, tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result).toEqual({ data: true });
    });
  });
});
