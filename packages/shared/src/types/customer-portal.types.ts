export interface CustomerBooking {
  id: string;
  unitNo: string;
  project: { name: string; address?: string };
  bookingDate: string | Date;
  agreementValue?: number;
}

export interface CustomerMilestone {
  id: string;
  title: string;
  status: string;
  date: string | Date;
  targetDate?: string | Date;
  completedAt?: string | Date;
  description?: string;
  imageUrl?: string;
}

export interface CustomerTicketMessage {
  id: string;
  content: string;
  senderType: string;
  createdAt: string | Date;
}

export interface CustomerTicket {
  id: string;
  title?: string;
  subject?: string;
  category?: string;
  priority?: string;
  status: string;
  messages: CustomerTicketMessage[];
  createdAt?: string | Date;
  updatedAt: string | Date;
}

export interface CustomerWarrantyClaim {
  id: string;
  title: string;
  status: string;
  unitNumber?: string;
  description?: string;
  unit?: { unitNo?: string; unitNumber?: string };
  createdAt: string | Date;
}

export interface CustomerDashboardData {
  customer: {
    firstName: string;
    lastName: string;
    email: string;
  };
  bookings: CustomerBooking[];
  upcomingMilestones: CustomerMilestone[];
}
