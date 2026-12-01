import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";
import type {
  ActionApprovalStepInput,
  AddDistributionInput,
} from "@pillar/shared";

/**
 * Default approval roles sequence for Submittals if none specified.
 * Contractor -> Architect -> Engineer -> Owner
 */
const DEFAULT_APPROVAL_CHAIN = ["contractor", "architect", "engineer"];

export const submitSubmittal = async (
  submittalId: string,
  tenantId: string,
  userId: string,
) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId },
    include: { approvalSteps: true },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" };
  }

  if (submittal.status !== "draft") {
    return {
      error: "INVALID_STATE",
      message: "Submittal is already submitted",
    };
  }

  // Initialize approval steps if not present
  if (submittal.approvalSteps.length === 0) {
    const stepsData = DEFAULT_APPROVAL_CHAIN.map((role, idx) => ({
      tenantId,
      submittalId,
      stepNumber: idx + 1,
      role,
      status: idx === 0 ? "under_review" : "pending",
      assigneeId: idx === 0 ? submittal.assignedToId : null,
    }));

    await prisma.submittalApprovalStep.createMany({
      data: stepsData,
    });
  } else {
    // Set first step status to under_review
    const firstStep = submittal.approvalSteps.sort(
      (a, b) => a.stepNumber - b.stepNumber,
    )[0];
    if (firstStep) {
      await prisma.submittalApprovalStep.update({
        where: { id: firstStep.id },
        data: { status: "under_review" },
      });
    }
  }

  const firstStepRole = DEFAULT_APPROVAL_CHAIN[0] || "architect";

  const updated = await prisma.submittal.update({
    where: { id: submittalId },
    data: {
      status: "submitted",
      ballInCourt: firstStepRole,
      dateSubmitted: new Date(),
    },
    include: {
      approvalSteps: {
        orderBy: { stepNumber: "asc" },
        include: {
          assignee: { select: { id: true, name: true, avatarUrl: true } },
        },
      },
      distributions: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      creator: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  if (submittal.assignedToId) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [submittal.assignedToId],
      type: "submittal_assigned",
      title: `Submittal Submitted: ${submittal.title}`,
      message: `Submittal ${submittal.submittalNumber} ("${submittal.title}") requires your review.`,
      link: `/projects/${submittal.projectId}/submittals/${submittal.id}`,
    });
  }

  return { data: updated };
};

export const takeApprovalAction = async (
  submittalId: string,
  stepId: string,
  tenantId: string,
  userId: string,
  input: ActionApprovalStepInput,
) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId },
    include: {
      approvalSteps: { orderBy: { stepNumber: "asc" } },
      creator: { select: { id: true, name: true } },
    },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" };
  }

  const targetStep = submittal.approvalSteps.find((s) => s.id === stepId);
  if (!targetStep) {
    return { error: "STEP_NOT_FOUND" };
  }

  if (targetStep.status !== "under_review" && targetStep.status !== "pending") {
    return {
      error: "INVALID_STEP_STATE",
      message: "Approval step is not open for action",
    };
  }

  const stepStatusMap: Record<string, string> = {
    approve: "approved",
    approve_as_noted: "approved_as_noted",
    revise_and_resubmit: "rejected",
    reject: "rejected",
  };

  const newStepStatus = stepStatusMap[input.action] || "approved";

  await prisma.submittalApprovalStep.update({
    where: { id: stepId },
    data: {
      status: newStepStatus,
      comments: input.comments || null,
      assigneeId: userId,
      actionDate: new Date(),
    },
  });

  const nextStep = submittal.approvalSteps.find(
    (s) => s.stepNumber === targetStep.stepNumber + 1 && s.status === "pending",
  );

  let updatedSubmittalStatus = submittal.status;
  let newBallInCourt = submittal.ballInCourt;
  let dateReviewed: Date | null = null;
  let dateClosed: Date | null = null;

  if (
    (input.action === "approve" || input.action === "approve_as_noted") &&
    nextStep
  ) {
    // Advance to next step
    newBallInCourt = nextStep.role;
    updatedSubmittalStatus = "under_review";

    await prisma.submittalApprovalStep.update({
      where: { id: nextStep.id },
      data: { status: "under_review" },
    });

    if (nextStep.assigneeId) {
      await notifyUsers(prisma, {
        tenantId,
        actorId: userId,
        userIds: [nextStep.assigneeId],
        type: "submittal_assigned",
        title: `Submittal Review Needed: ${submittal.title}`,
        message: `Submittal ${submittal.submittalNumber} advanced to step ${nextStep.stepNumber} (${nextStep.role}).`,
        link: `/projects/${submittal.projectId}/submittals/${submittal.id}`,
      });
    }
  } else {
    // Final step OR rejection/revision required
    dateReviewed = new Date();

    if (input.action === "approve") {
      updatedSubmittalStatus = "approved";
      dateClosed = new Date();
    } else if (input.action === "approve_as_noted") {
      updatedSubmittalStatus = "approved_as_noted";
      dateClosed = new Date();
    } else if (input.action === "revise_and_resubmit") {
      updatedSubmittalStatus = "revise_and_resubmit";
    } else {
      updatedSubmittalStatus = "rejected";
    }
  }

  const updatedSubmittal = await prisma.submittal.update({
    where: { id: submittalId },
    data: {
      status: updatedSubmittalStatus,
      ballInCourt: newBallInCourt,
      dateReviewed: dateReviewed || undefined,
      dateClosed: dateClosed || undefined,
      officialResponse: input.officialResponse || submittal.officialResponse,
      reviewedById: userId,
    },
    include: {
      approvalSteps: {
        orderBy: { stepNumber: "asc" },
        include: {
          assignee: { select: { id: true, name: true, avatarUrl: true } },
        },
      },
      distributions: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      creator: { select: { id: true, name: true, avatarUrl: true } },
      reviewedBy: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  // Notify creator on final resolution
  if (dateReviewed && submittal.createdBy) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [submittal.createdBy],
      type: "submittal_reviewed",
      title: `Submittal ${updatedSubmittalStatus.replace(/_/g, " ").toUpperCase()}: ${submittal.title}`,
      message: `Submittal ${submittal.submittalNumber} was marked ${updatedSubmittalStatus}.`,
      link: `/projects/${submittal.projectId}/submittals/${submittal.id}`,
    });
  }

  return { data: updatedSubmittal };
};

export const createRevision = async (
  submittalId: string,
  tenantId: string,
  userId: string,
  notes?: string,
) => {
  const original = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId },
    include: { attachments: { where: { deletedAt: null } } },
  });

  if (!original) {
    return { error: "NOT_FOUND" };
  }

  const newRevisionNumber = original.revisionNumber + 1;
  const baseNumber = original.submittalNumber.split(".R")[0];
  const newSubmittalNumber = `${baseNumber}.R${newRevisionNumber}`;

  const revision = await prisma.submittal.create({
    data: {
      tenantId,
      projectId: original.projectId,
      submittalNumber: newSubmittalNumber,
      title: original.title,
      description: notes
        ? `${original.description || ""}\n\nRevision Notes: ${notes}`.trim()
        : original.description,
      type: original.type,
      specSection: original.specSection,
      status: "draft",
      priority: original.priority,
      ballInCourt: "contractor",
      assignedToId: original.assignedToId,
      dueDate: original.dueDate,
      leadTimeDays: original.leadTimeDays,
      requiredOnSiteDate: original.requiredOnSiteDate,
      revisionNumber: newRevisionNumber,
      previousSubmittalId: original.id,
      createdBy: userId,
    },
    include: {
      creator: { select: { id: true, name: true, avatarUrl: true } },
      assignedTo: { select: { id: true, name: true, avatarUrl: true } },
    },
  });

  // Copy attachments if any
  if (original.attachments.length > 0) {
    const attachmentData = original.attachments.map((att) => ({
      tenantId,
      submittalId: revision.id,
      fileName: att.fileName,
      fileUrl: att.fileUrl,
      fileType: att.fileType,
      fileSize: att.fileSize,
      description: att.description,
      uploadedBy: userId,
    }));

    await prisma.submittalAttachment.createMany({
      data: attachmentData,
    });
  }

  return { data: revision };
};

export const getSubmittalHistory = async (
  submittalId: string,
  tenantId: string,
) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId },
    include: {
      previousSubmittal: {
        include: {
          creator: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
      },
      revisions: {
        orderBy: { revisionNumber: "asc" },
        include: {
          creator: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" };
  }

  return {
    data: {
      current: submittal,
      previous: submittal.previousSubmittal,
      revisions: submittal.revisions,
    },
  };
};

export const addDistribution = async (
  submittalId: string,
  tenantId: string,
  input: AddDistributionInput,
) => {
  const submittal = await prisma.submittal.findFirst({
    where: { id: submittalId, tenantId },
  });

  if (!submittal) {
    return { error: "NOT_FOUND" };
  }

  const distribution = await prisma.submittalDistribution.create({
    data: {
      tenantId,
      submittalId,
      userId: input.userId || null,
      email: input.email || null,
      role: input.role || null,
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  return { data: distribution };
};

export const removeDistribution = async (distId: string, tenantId: string) => {
  const existing = await prisma.submittalDistribution.findFirst({
    where: { id: distId, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  await prisma.submittalDistribution.delete({
    where: { id: distId, tenantId },
  });

  return { data: true };
};
