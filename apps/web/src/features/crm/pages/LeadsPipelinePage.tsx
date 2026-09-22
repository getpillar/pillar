import React, { useState, useEffect } from "react";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "@hello-pangea/dnd";
import { Plus, Phone, Mail, MoreVertical, Search } from "lucide-react";
import {
  useLeads,
  useUpdateLead,
  useCreateLead,
} from "@/features/crm/hooks/useCrm";
import { CreateLeadModal } from "@/features/crm/components/CreateLeadModal";
import type { Lead, LeadStatus } from "@pillar/shared";
import { Link } from "react-router-dom";

const STATUS_COLUMNS: { id: LeadStatus; title: string; color: string }[] = [
  {
    id: "new",
    title: "New",
    color: "bg-blue-50 border-blue-200 text-blue-700",
  },
  {
    id: "contacted",
    title: "Contacted",
    color: "bg-purple-50 border-purple-200 text-purple-700",
  },
  {
    id: "qualified",
    title: "Qualified",
    color: "bg-yellow-50 border-yellow-200 text-yellow-700",
  },
  {
    id: "site_visit",
    title: "Site Visit",
    color: "bg-indigo-50 border-indigo-200 text-indigo-700",
  },
  {
    id: "negotiation",
    title: "Negotiation",
    color: "bg-orange-50 border-orange-200 text-orange-700",
  },
  {
    id: "booked",
    title: "Booked",
    color: "bg-emerald-50 border-emerald-200 text-emerald-700",
  },
  { id: "lost", title: "Lost", color: "bg-red-50 border-red-200 text-red-700" },
];

export function LeadsPipelinePage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const { data: leadsResponse, isLoading } = useLeads({
    search: searchTerm || undefined,
    limit: 100,
  });
  const updateLead = useUpdateLead();
  const createLeadMutation = useCreateLead();
  const [columns, setColumns] = useState<Record<string, Lead[]>>({});

  useEffect(() => {
    if (leadsResponse) {
      const leads = Array.isArray(leadsResponse)
        ? leadsResponse
        : leadsResponse.items || [];

      const grouped: Record<string, Lead[]> = {};
      STATUS_COLUMNS.forEach((col) => {
        grouped[col.id] = leads.filter((l: Lead) => l.status === col.id);
      });
      setColumns(grouped);
    }
  }, [leadsResponse]);

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;

    const { source, destination, draggableId } = result;

    if (source.droppableId !== destination.droppableId) {
      const sourceCol = columns[source.droppableId];
      const destCol = columns[destination.droppableId];
      const sourceItems = [...sourceCol];
      const destItems = [...destCol];

      const [removed] = sourceItems.splice(source.index, 1);
      removed.status = destination.droppableId as LeadStatus;
      destItems.splice(destination.index, 0, removed);

      setColumns({
        ...columns,
        [source.droppableId]: sourceItems,
        [destination.droppableId]: destItems,
      });

      updateLead.mutate({
        id: draggableId,
        data: { status: destination.droppableId as LeadStatus },
      });
    } else {
      const col = columns[source.droppableId];
      const items = [...col];
      const [removed] = items.splice(source.index, 1);
      items.splice(destination.index, 0, removed);

      setColumns({
        ...columns,
        [source.droppableId]: items,
      });
    }
  };

  if (isLoading && !leadsResponse)
    return <div className="p-8">Loading CRM Pipeline...</div>;

  const totalCount =
    !Array.isArray(leadsResponse) && leadsResponse?.pagination
      ? leadsResponse.pagination.total
      : Object.values(columns).reduce((acc, col) => acc + col.length, 0);

  return (
    <div className="h-full flex flex-col bg-gray-50">
      <div className="p-6 bg-white border-b border-gray-200 flex flex-col sm:flex-row justify-between sm:items-center gap-4 shrink-0">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">Sales Pipeline</h1>
            <span className="bg-gray-100 text-gray-700 text-xs font-semibold px-2.5 py-1 rounded-full">
              {totalCount} {totalCount === 1 ? "Lead" : "Leads"}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Manage and track property leads with real-time pipeline status
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search leads..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 w-48 sm:w-64"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Lead
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-x-auto p-6">
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="flex gap-6 h-full min-w-max pb-4">
            {STATUS_COLUMNS.map((col) => (
              <div key={col.id} className="w-80 flex flex-col">
                <div
                  className={`px-3 py-2 rounded-t-lg border-t border-x font-medium text-sm flex justify-between items-center ${col.color}`}
                >
                  <span>{col.title}</span>
                  <span className="bg-white/50 px-2 py-0.5 rounded-full text-xs">
                    {columns[col.id]?.length || 0}
                  </span>
                </div>
                <Droppable droppableId={col.id}>
                  {(provided, snapshot) => (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className={`flex-1 rounded-b-lg border-x border-b border-gray-200 p-3 min-h-[200px] transition-colors ${
                        snapshot.isDraggingOver
                          ? "bg-gray-100"
                          : "bg-gray-50/50"
                      }`}
                    >
                      {columns[col.id]?.map((lead, index) => (
                        <Draggable
                          key={lead.id}
                          draggableId={lead.id}
                          index={index}
                        >
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              style={
                                {
                                  ...provided.draggableProps.style,
                                } as React.CSSProperties
                              }
                              className={`bg-white p-4 rounded-lg shadow-sm border border-gray-200 mb-3 group ${
                                snapshot.isDragging
                                  ? "shadow-md ring-2 ring-indigo-500"
                                  : "hover:border-indigo-300"
                              }`}
                            >
                              <div className="flex justify-between items-start mb-2">
                                <Link
                                  to={`/crm/leads/${lead.id}`}
                                  className="font-semibold text-gray-900 hover:text-indigo-600"
                                >
                                  {lead.name}
                                </Link>
                                <button className="text-gray-400 hover:text-gray-600 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                              </div>

                              <div className="text-xs text-gray-500 mb-3 space-y-1">
                                {lead.phone && (
                                  <div className="flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5" />
                                    {lead.phone}
                                  </div>
                                )}
                                {lead.email && (
                                  <div className="flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5" />
                                    <span className="truncate">
                                      {lead.email}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                                      lead.score > 70
                                        ? "bg-green-100 text-green-700"
                                        : lead.score > 30
                                          ? "bg-yellow-100 text-yellow-700"
                                          : "bg-red-100 text-red-700"
                                    }`}
                                  >
                                    Score: {lead.score}
                                  </span>
                                  <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full capitalize">
                                    {lead.source.replace("_", " ")}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            ))}
          </div>
        </DragDropContext>
      </div>

      <CreateLeadModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={async (data) => {
          await createLeadMutation.mutateAsync(data);
          setIsCreateOpen(false);
        }}
        isSubmitting={createLeadMutation.isPending}
      />
    </div>
  );
}
