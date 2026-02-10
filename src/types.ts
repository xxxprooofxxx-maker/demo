export type Intent =
  | "book_appointment"
  | "check_availability"
  | "reschedule"
  | "cancel"
  | "service_inquiry"
  | "opening_hours"
  | "unknown";

export interface Appointment {
  id: string;
  customerName: string;
  contactNumber: string;
  email?: string;
  serviceId: string;
  serviceName: string;
  stylistId: string;
  stylistName: string;
  startTime: Date;
  endTime: Date;
  status: "confirmed" | "cancelled" | "rescheduled";
  createdAt: Date;
}

export interface ConversationState {
  callSid: string;
  intent: Intent | null;
  collectedFields: Partial<AppointmentFields>;
  confirmed: boolean;
  turnCount: number;
  existingAppointmentId?: string;
}

export interface AppointmentFields {
  serviceType: string;
  preferredTime: string;
  stylistPreference: string;
  customerName: string;
  contactNumber: string;
  email?: string;
}

export interface TimeSlot {
  start: Date;
  end: Date;
  stylistId: string;
  stylistName: string;
}

export interface CallLog {
  callSid: string;
  callerNumber: string;
  intent: Intent | null;
  outcome: "booked" | "cancelled" | "rescheduled" | "inquiry_answered" | "incomplete";
  appointmentId?: string;
  timestamp: Date;
  duration: number;
}
