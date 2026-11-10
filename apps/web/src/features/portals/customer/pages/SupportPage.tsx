import { useState } from "react";
import {
  useCustomerTickets,
  useCreateCustomerTicket,
  useReplyCustomerTicket,
  useCloseCustomerTicket,
} from "@/features/portals/customer/hooks/useCustomerPortal";
import { LoadingSpinner } from "@/components/ui";
import {
  Plus,
  MessageSquare,
  Clock,
  Search,
  Paperclip,
  Send,
} from "lucide-react";
import { format } from "date-fns";

import type { CustomerTicket, CustomerTicketMessage } from "@pillar/shared";

export function SupportPage() {
  const { data: tickets, isLoading } = useCustomerTickets();
  const createMutation = useCreateCustomerTicket();
  const replyMutation = useReplyCustomerTicket();
  const closeMutation = useCloseCustomerTicket();

  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [newTicket, setNewTicket] = useState({
    subject: "",
    category: "general",
    message: "",
  });

  if (isLoading) return <LoadingSpinner />;

  const activeTicket = tickets?.find(
    (t: CustomerTicket) => t.id === activeTicketId,
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(newTicket, {
      onSuccess: () => {
        setIsCreating(false);
        setNewTicket({ subject: "", category: "general", message: "" });
      },
    });
  };

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicketId || !newMessage.trim()) return;

    replyMutation.mutate(
      { id: activeTicketId, data: { message: newMessage } },
      { onSuccess: () => setNewMessage("") },
    );
  };

  const handleClose = () => {
    if (!activeTicketId) return;
    closeMutation.mutate({
      id: activeTicketId,
      data: { reason: "Closed by customer" },
    });
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-6">
      {/* Sidebar / Ticket List */}
      <div
        className={`w-full md:w-1/3 flex flex-col border rounded-2xl bg-white dark:bg-slate-900 dark:border-slate-800 ${activeTicketId || isCreating ? "hidden md:flex" : "flex"}`}
      >
        <div className="p-4 border-b dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-semibold text-lg">Support Tickets</h2>
          <button
            onClick={() => {
              setIsCreating(true);
              setActiveTicketId(null);
            }}
            className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 border-b dark:border-slate-800">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search tickets..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          {tickets?.map((ticket: CustomerTicket) => (
            <button
              key={ticket.id}
              onClick={() => {
                setActiveTicketId(ticket.id);
                setIsCreating(false);
              }}
              className={`w-full text-left p-4 rounded-xl border transition-all ${activeTicketId === ticket.id ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/20" : "border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
            >
              <div className="flex justify-between items-start mb-1">
                <span className="font-medium text-slate-900 dark:text-white truncate pr-2">
                  {ticket.subject}
                </span>
                <span
                  className={`text-[10px] px-2 py-1 rounded-full whitespace-nowrap ${ticket.status === "open" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}
                >
                  {ticket.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 line-clamp-1">
                {ticket.messages[0]?.content}
              </p>
              <div className="flex items-center gap-2 mt-3 text-[10px] text-slate-400">
                <Clock className="h-3 w-3" />
                {format(new Date(ticket.updatedAt), "MMM dd, hh:mm a")}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div
        className={`w-full md:w-2/3 border rounded-2xl bg-white dark:bg-slate-900 dark:border-slate-800 flex flex-col ${!activeTicketId && !isCreating ? "hidden md:flex items-center justify-center" : "flex"}`}
      >
        {!activeTicketId && !isCreating && (
          <div className="text-center text-slate-500">
            <MessageSquare className="h-12 w-12 mx-auto text-slate-300 mb-4" />
            <p>Select a ticket to view details</p>
          </div>
        )}

        {isCreating && (
          <div className="flex flex-col h-full p-6">
            <h2 className="text-xl font-bold mb-6">Create New Ticket</h2>
            <form onSubmit={handleCreate} className="space-y-4 max-w-lg">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={newTicket.subject}
                  onChange={(e) =>
                    setNewTicket({ ...newTicket, subject: e.target.value })
                  }
                  className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Category
                </label>
                <select
                  value={newTicket.category}
                  onChange={(e) =>
                    setNewTicket({ ...newTicket, category: e.target.value })
                  }
                  className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700"
                >
                  <option value="general">General Inquiry</option>
                  <option value="payment">Payments / Finance</option>
                  <option value="construction">Construction Updates</option>
                  <option value="document">Documents</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Message
                </label>
                <textarea
                  required
                  rows={5}
                  value={newTicket.message}
                  onChange={(e) =>
                    setNewTicket({ ...newTicket, message: e.target.value })
                  }
                  className="w-full p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700 resize-none"
                />
              </div>
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="px-6 py-3 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700 transition-colors"
              >
                {createMutation.isPending ? "Submitting..." : "Submit Ticket"}
              </button>
            </form>
          </div>
        )}

        {activeTicket && (
          <div className="flex flex-col h-full">
            <div className="p-6 border-b dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">{activeTicket.subject}</h2>
                <div className="flex items-center gap-3 mt-1 text-sm text-slate-500">
                  <span className="capitalize">
                    Ticket #{activeTicket.id.split("-")[0]}
                  </span>
                  <span>•</span>
                  <span className="capitalize">{activeTicket.category}</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`px-3 py-1 text-xs font-medium rounded-full ${
                    activeTicket.status === "open"
                      ? "bg-amber-100 text-amber-700"
                      : activeTicket.status === "closed"
                        ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {activeTicket.status}
                </span>
                {activeTicket.status !== "closed" && (
                  <button
                    type="button"
                    disabled={closeMutation.isPending}
                    onClick={handleClose}
                    className="px-3 py-1 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    {closeMutation.isPending ? "Closing..." : "Close Ticket"}
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {(activeTicket.messages as CustomerTicketMessage[]).map(
                (msg: CustomerTicketMessage) => {
                  const isCustomer = msg.senderType === "customer";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isCustomer ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl p-4 ${isCustomer ? "bg-blue-600 text-white rounded-tr-sm" : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white rounded-tl-sm"}`}
                      >
                        <p className="text-sm whitespace-pre-wrap">
                          {msg.content}
                        </p>
                        <span
                          className={`text-[10px] mt-2 block ${isCustomer ? "text-blue-200" : "text-slate-400"}`}
                        >
                          {format(new Date(msg.createdAt), "MMM dd, hh:mm a")}
                        </span>
                      </div>
                    </div>
                  );
                },
              )}
            </div>

            <div className="p-4 border-t dark:border-slate-800">
              {activeTicket.status === "closed" ? (
                <div className="p-2 text-center text-sm text-slate-500">
                  This ticket is closed. Open a new ticket if you need further
                  assistance.
                </div>
              ) : (
                <form
                  onSubmit={handleReply}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    className="p-3 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    <Paperclip className="h-5 w-5" />
                  </button>
                  <input
                    type="text"
                    placeholder="Type your reply..."
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    className="flex-1 p-3 bg-slate-50 border rounded-xl dark:bg-slate-800 dark:border-slate-700 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={replyMutation.isPending || !newMessage.trim()}
                    className="p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    <Send className="h-5 w-5" />
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
