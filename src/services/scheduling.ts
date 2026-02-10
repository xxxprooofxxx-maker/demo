import { v4 as uuidv4 } from "uuid";
import { Appointment, TimeSlot } from "../types";
import { AppConfig } from "../config";
import { logger } from "../logger";

export class SchedulingService {
  private appointments: Map<string, Appointment> = new Map();
  private config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  async checkAvailability(
    date: Date,
    serviceId: string,
    stylistId?: string
  ): Promise<TimeSlot[]> {
    const service = this.config.salon.services.find((s) => s.id === serviceId);
    if (!service) {
      logger.warn(`Service not found: ${serviceId}`);
      return [];
    }

    const dayName = this.getDayName(date);
    const hours = this.config.salon.openingHours[dayName];
    if (!hours || hours.open === "closed") {
      return [];
    }

    const eligibleStylists = stylistId
      ? this.config.salon.stylists.filter((s) => s.id === stylistId)
      : this.config.salon.stylists.filter((s) =>
          s.specialties.includes(serviceId)
        );

    const slots: TimeSlot[] = [];

    for (const stylist of eligibleStylists) {
      const daySlots = this.generateTimeSlots(
        date,
        hours.open,
        hours.close,
        service.durationMinutes,
        stylist.id,
        stylist.name
      );

      for (const slot of daySlots) {
        const hasConflict = this.hasConflict(slot.start, slot.end, stylist.id);
        if (!hasConflict) {
          slots.push(slot);
        }
      }
    }

    return slots;
  }

  async bookAppointment(
    customerName: string,
    contactNumber: string,
    serviceId: string,
    stylistId: string,
    startTime: Date,
    email?: string
  ): Promise<Appointment | null> {
    const service = this.config.salon.services.find((s) => s.id === serviceId);
    const stylist = this.config.salon.stylists.find((s) => s.id === stylistId);
    if (!service || !stylist) {
      logger.error("Invalid service or stylist for booking");
      return null;
    }

    const endTime = new Date(
      startTime.getTime() + service.durationMinutes * 60000
    );

    if (this.hasConflict(startTime, endTime, stylistId)) {
      logger.warn("Double booking prevented", { stylistId, startTime });
      return null;
    }

    const appointment: Appointment = {
      id: uuidv4(),
      customerName,
      contactNumber,
      email,
      serviceId,
      serviceName: service.name,
      stylistId,
      stylistName: stylist.name,
      startTime,
      endTime,
      status: "confirmed",
      createdAt: new Date(),
    };

    this.appointments.set(appointment.id, appointment);
    logger.info("Appointment booked", {
      appointmentId: appointment.id,
      customer: customerName,
      service: service.name,
      stylist: stylist.name,
      time: startTime.toISOString(),
    });

    return appointment;
  }

  async cancelAppointment(appointmentId: string): Promise<boolean> {
    const appointment = this.appointments.get(appointmentId);
    if (!appointment) {
      return false;
    }

    appointment.status = "cancelled";
    this.appointments.set(appointmentId, appointment);
    logger.info("Appointment cancelled", { appointmentId });
    return true;
  }

  async rescheduleAppointment(
    appointmentId: string,
    newStartTime: Date
  ): Promise<Appointment | null> {
    const existing = this.appointments.get(appointmentId);
    if (!existing) {
      return null;
    }

    const service = this.config.salon.services.find(
      (s) => s.id === existing.serviceId
    );
    if (!service) {
      return null;
    }

    const newEndTime = new Date(
      newStartTime.getTime() + service.durationMinutes * 60000
    );

    if (this.hasConflict(newStartTime, newEndTime, existing.stylistId, appointmentId)) {
      return null;
    }

    existing.status = "rescheduled";
    this.appointments.set(appointmentId, existing);

    const rescheduled = await this.bookAppointment(
      existing.customerName,
      existing.contactNumber,
      existing.serviceId,
      existing.stylistId,
      newStartTime,
      existing.email
    );

    return rescheduled;
  }

  findAppointmentByPhone(phone: string): Appointment | undefined {
    for (const appointment of this.appointments.values()) {
      if (
        appointment.contactNumber === phone &&
        appointment.status === "confirmed" &&
        appointment.startTime > new Date()
      ) {
        return appointment;
      }
    }
    return undefined;
  }

  getOpeningHoursText(): string {
    const dayNames: Record<string, string> = {
      monday: "Понеделник",
      tuesday: "Вторник",
      wednesday: "Сряда",
      thursday: "Четвъртък",
      friday: "Петък",
      saturday: "Събота",
      sunday: "Неделя",
    };

    const lines: string[] = [];
    for (const [day, hours] of Object.entries(this.config.salon.openingHours)) {
      const bgDay = dayNames[day] || day;
      if (hours.open === "closed") {
        lines.push(`${bgDay}: Затворено`);
      } else {
        lines.push(`${bgDay}: ${hours.open} - ${hours.close}`);
      }
    }
    return lines.join(". ");
  }

  getServicesText(): string {
    return this.config.salon.services
      .map((s) => `${s.name} - ${s.durationMinutes} минути, ${s.price} лв.`)
      .join(". ");
  }

  getStylistsText(): string {
    return this.config.salon.stylists
      .map((s) => {
        const specialtyNames = s.specialties
          .map((sp) => {
            const svc = this.config.salon.services.find((sv) => sv.id === sp);
            return svc?.name || sp;
          })
          .join(", ");
        return `${s.name} - ${specialtyNames}`;
      })
      .join(". ");
  }

  private generateTimeSlots(
    date: Date,
    openTime: string,
    closeTime: string,
    durationMinutes: number,
    stylistId: string,
    stylistName: string
  ): TimeSlot[] {
    const slots: TimeSlot[] = [];
    const [openH, openM] = openTime.split(":").map(Number);
    const [closeH, closeM] = closeTime.split(":").map(Number);

    const start = new Date(date);
    start.setHours(openH, openM, 0, 0);

    const end = new Date(date);
    end.setHours(closeH, closeM, 0, 0);

    const now = new Date();
    let current = new Date(start);

    while (current.getTime() + durationMinutes * 60000 <= end.getTime()) {
      if (current > now) {
        slots.push({
          start: new Date(current),
          end: new Date(current.getTime() + durationMinutes * 60000),
          stylistId,
          stylistName,
        });
      }
      current = new Date(current.getTime() + 30 * 60000); // 30-min increments
    }

    return slots;
  }

  private hasConflict(
    start: Date,
    end: Date,
    stylistId: string,
    excludeId?: string
  ): boolean {
    for (const appointment of this.appointments.values()) {
      if (appointment.id === excludeId) continue;
      if (appointment.status !== "confirmed") continue;
      if (appointment.stylistId !== stylistId) continue;

      if (start < appointment.endTime && end > appointment.startTime) {
        return true;
      }
    }
    return false;
  }

  private getDayName(date: Date): string {
    const days = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];
    return days[date.getDay()];
  }
}
