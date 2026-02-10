import { Appointment } from "../types";
import { AppConfig } from "../config";
import { logger } from "../logger";

export class NotificationService {
  private config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  async sendConfirmation(
    appointment: Appointment,
    type: "booked" | "rescheduled"
  ): Promise<void> {
    const actionText = type === "booked" ? "потвърден" : "преместен";
    const message = this.buildConfirmationMessage(appointment, actionText);

    await Promise.all([
      this.sendSms(appointment.contactNumber, message),
      appointment.email
        ? this.sendEmail(appointment.email, "Потвърждение на час", message)
        : Promise.resolve(),
    ]);
  }

  async sendCancellation(appointment: Appointment): Promise<void> {
    const message =
      `${this.config.salon.name}: Вашият час за ${appointment.serviceName} ` +
      `на ${this.formatDate(appointment.startTime)} е отменен. ` +
      `За нов час, моля обадете се отново. Благодарим!`;

    await Promise.all([
      this.sendSms(appointment.contactNumber, message),
      appointment.email
        ? this.sendEmail(appointment.email, "Отмяна на час", message)
        : Promise.resolve(),
    ]);
  }

  async sendReminder(appointment: Appointment): Promise<void> {
    const message =
      `${this.config.salon.name}: Напомняме ви за вашия час за ${appointment.serviceName} ` +
      `при ${appointment.stylistName} утре в ${this.formatTime(appointment.startTime)}. ` +
      `Очакваме ви!`;

    await Promise.all([
      this.sendSms(appointment.contactNumber, message),
      appointment.email
        ? this.sendEmail(appointment.email, "Напомняне за час", message)
        : Promise.resolve(),
    ]);
  }

  private buildConfirmationMessage(
    appointment: Appointment,
    actionText: string
  ): string {
    return (
      `${this.config.salon.name}: Вашият час е ${actionText}! ` +
      `${appointment.serviceName} при ${appointment.stylistName}, ` +
      `${this.formatDate(appointment.startTime)}. ` +
      `Очакваме ви!`
    );
  }

  private async sendSms(to: string, body: string): Promise<void> {
    if (!this.config.twilio.accountSid) {
      logger.info("SMS (dry run)", { to, body });
      return;
    }

    try {
      const twilio = await import("twilio");
      const client = twilio.default(
        this.config.twilio.accountSid,
        this.config.twilio.authToken
      );
      await client.messages.create({
        body,
        from: this.config.twilio.phoneNumber,
        to,
      });
      logger.info("SMS sent", { to });
    } catch (error) {
      logger.error("Failed to send SMS", { to, error });
    }
  }

  private async sendEmail(
    to: string,
    subject: string,
    text: string
  ): Promise<void> {
    if (!this.config.smtp.host) {
      logger.info("Email (dry run)", { to, subject, text });
      return;
    }

    try {
      const nodemailer = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host: this.config.smtp.host,
        port: this.config.smtp.port,
        auth: {
          user: this.config.smtp.user,
          pass: this.config.smtp.pass,
        },
      });

      await transporter.sendMail({
        from: this.config.smtp.from,
        to,
        subject,
        text,
      });
      logger.info("Email sent", { to, subject });
    } catch (error) {
      logger.error("Failed to send email", { to, error });
    }
  }

  private formatDate(date: Date): string {
    const bgMonths = [
      "януари", "февруари", "март", "април", "май", "юни",
      "юли", "август", "септември", "октомври", "ноември", "декември",
    ];
    return `${date.getDate()} ${bgMonths[date.getMonth()]}, ${this.formatTime(date)}`;
  }

  private formatTime(date: Date): string {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
}
