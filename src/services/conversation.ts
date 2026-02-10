import { Intent, ConversationState, AppointmentFields } from "../types";
import { AppConfig } from "../config";
import { SchedulingService } from "./scheduling";
import { NotificationService } from "./notifications";
import { logger } from "../logger";

const REQUIRED_FIELDS: (keyof AppointmentFields)[] = [
  "serviceType",
  "preferredTime",
  "stylistPreference",
  "customerName",
  "contactNumber",
];

export class ConversationManager {
  private sessions: Map<string, ConversationState> = new Map();
  private config: AppConfig;
  private scheduling: SchedulingService;
  private notifications: NotificationService;

  constructor(
    config: AppConfig,
    scheduling: SchedulingService,
    notifications: NotificationService
  ) {
    this.config = config;
    this.scheduling = scheduling;
    this.notifications = notifications;
  }

  getOrCreateSession(callSid: string): ConversationState {
    if (!this.sessions.has(callSid)) {
      this.sessions.set(callSid, {
        callSid,
        intent: null,
        collectedFields: {},
        confirmed: false,
        turnCount: 0,
      });
    }
    return this.sessions.get(callSid)!;
  }

  async processInput(callSid: string, text: string): Promise<string> {
    const session = this.getOrCreateSession(callSid);
    session.turnCount++;

    logger.info("Processing input", { callSid, text, turn: session.turnCount });

    if (!session.intent) {
      session.intent = this.detectIntent(text);
      if (!session.intent || session.intent === "unknown") {
        return this.buildGreeting();
      }
    }

    switch (session.intent) {
      case "book_appointment":
        return this.handleBooking(session, text);
      case "check_availability":
        return this.handleAvailabilityCheck(session, text);
      case "reschedule":
        return this.handleReschedule(session, text);
      case "cancel":
        return this.handleCancellation(session, text);
      case "service_inquiry":
        return this.handleServiceInquiry();
      case "opening_hours":
        return this.handleOpeningHours();
      default:
        return "Съжалявам, не разбрах. Мога да ви помогна с резервация, проверка на свободни часове, промяна или отмяна на час. Какво желаете?";
    }
  }

  getGreeting(): string {
    const salonName = this.config.salon.name;
    return `Здравейте! Благодарим ви, че се обадихте на ${salonName}. Как мога да ви помогна? Мога да ви запиша за час, да проверя свободни часове, да променя или отменя съществуващ час, или да ви дам информация за нашите услуги.`;
  }

  endSession(callSid: string): void {
    this.sessions.delete(callSid);
  }

  private detectIntent(text: string): Intent {
    const lower = text.toLowerCase();

    const intentPatterns: [Intent, string[]][] = [
      ["book_appointment", ["запиш", "резервир", "час", "запаз", "искам час", "нов час", "запишете ме"]],
      ["check_availability", ["свободн", "наличн", "кога имате", "кога може", "има ли"]],
      ["reschedule", ["промен", "преместя", "друг час", "пренасроч"]],
      ["cancel", ["отмен", "откаж", "анулир", "не мога да дойда"]],
      ["service_inquiry", ["услуг", "цен", "какво предлагате", "колко струва", "фризьор"]],
      ["opening_hours", ["работно време", "кога работите", "отворен", "затворен", "кога сте"]],
    ];

    for (const [intent, patterns] of intentPatterns) {
      if (patterns.some((p) => lower.includes(p))) {
        return intent;
      }
    }

    return "unknown";
  }

  private async handleBooking(
    session: ConversationState,
    text: string
  ): Promise<string> {
    this.extractFields(session, text);

    const missing = this.getMissingFields(session);
    if (missing.length > 0) {
      return this.askForField(missing[0]);
    }

    if (!session.confirmed) {
      session.confirmed = true;
      return this.buildConfirmationSummary(session);
    }

    if (this.isAffirmative(text)) {
      return this.commitBooking(session);
    }

    if (this.isNegative(text)) {
      session.confirmed = false;
      session.collectedFields = {};
      return "Добре, нека започнем отначало. Каква услуга желаете?";
    }

    return "Моля, потвърдете с 'да' или 'не'. Желаете ли да потвърдите часа?";
  }

  private async handleAvailabilityCheck(
    session: ConversationState,
    text: string
  ): Promise<string> {
    this.extractFields(session, text);

    const serviceId = this.matchService(session.collectedFields.serviceType || text);
    if (!serviceId) {
      return `За коя услуга искате да проверим? Предлагаме: ${this.scheduling.getServicesText()}`;
    }

    const date = this.parseDate(session.collectedFields.preferredTime || text);
    if (!date) {
      return "За кой ден искате да проверим наличността?";
    }

    const stylistId = this.matchStylist(session.collectedFields.stylistPreference);
    const slots = await this.scheduling.checkAvailability(date, serviceId, stylistId || undefined);

    if (slots.length === 0) {
      return "За съжаление, няма свободни часове за избраната дата. Искате ли да проверим друга дата?";
    }

    const slotText = slots
      .slice(0, 5)
      .map(
        (s) =>
          `${s.start.getHours()}:${String(s.start.getMinutes()).padStart(2, "0")} при ${s.stylistName}`
      )
      .join(", ");

    return `Свободни часове: ${slotText}. Искате ли да запазите някой от тях?`;
  }

  private async handleReschedule(
    session: ConversationState,
    text: string
  ): Promise<string> {
    this.extractFields(session, text);

    const phone = session.collectedFields.contactNumber;
    if (!phone) {
      return "Моля, кажете ми телефонния номер, с който е направена резервацията.";
    }

    const existing = this.scheduling.findAppointmentByPhone(phone);
    if (!existing) {
      return "Не намерих резервация с този телефонен номер. Моля, проверете номера и опитайте отново.";
    }

    session.existingAppointmentId = existing.id;

    const newTime = session.collectedFields.preferredTime;
    if (!newTime) {
      return `Намерих вашата резервация за ${existing.serviceName} на ${this.formatDate(existing.startTime)}. За кога искате да я преместим?`;
    }

    const newDate = this.parseDate(newTime);
    if (!newDate) {
      return "Не успях да разбера датата. Моля, кажете я отново.";
    }

    const result = await this.scheduling.rescheduleAppointment(existing.id, newDate);
    if (!result) {
      return "За съжаление, избраният час не е свободен. Моля, изберете друг час.";
    }

    await this.notifications.sendConfirmation(result, "rescheduled");
    return `Часът ви е преместен за ${this.formatDate(result.startTime)}. Ще получите потвърждение по SMS. Благодаря!`;
  }

  private async handleCancellation(
    session: ConversationState,
    text: string
  ): Promise<string> {
    this.extractFields(session, text);

    const phone = session.collectedFields.contactNumber;
    if (!phone) {
      return "Моля, кажете ми телефонния номер, с който е направена резервацията.";
    }

    const existing = this.scheduling.findAppointmentByPhone(phone);
    if (!existing) {
      return "Не намерих резервация с този телефонен номер. Моля, проверете номера и опитайте отново.";
    }

    if (!session.confirmed) {
      session.confirmed = true;
      session.existingAppointmentId = existing.id;
      return `Намерих вашата резервация за ${existing.serviceName} на ${this.formatDate(existing.startTime)} при ${existing.stylistName}. Сигурни ли сте, че искате да я отмените?`;
    }

    if (this.isAffirmative(text)) {
      const success = await this.scheduling.cancelAppointment(existing.id);
      if (success) {
        await this.notifications.sendCancellation(existing);
        return "Резервацията ви е отменена успешно. Ще получите потвърждение по SMS. Благодарим и ви очакваме отново!";
      }
      return "Възникна проблем при отмяната. Моля, опитайте отново или посетете салона лично.";
    }

    return "Добре, резервацията ви остава непроменена. Има ли нещо друго, с което мога да ви помогна?";
  }

  private handleServiceInquiry(): string {
    const services = this.scheduling.getServicesText();
    const stylists = this.scheduling.getStylistsText();
    return `Предлагаме следните услуги: ${services}. Нашите стилисти са: ${stylists}. Желаете ли да запазите час?`;
  }

  private handleOpeningHours(): string {
    const hours = this.scheduling.getOpeningHoursText();
    return `Нашето работно време е: ${hours}. Желаете ли да запазите час?`;
  }

  private extractFields(session: ConversationState, text: string): void {
    const fields = session.collectedFields;

    const serviceMatch = this.matchService(text);
    if (serviceMatch && !fields.serviceType) {
      fields.serviceType = serviceMatch;
    }

    const stylistMatch = this.matchStylist(text);
    if (stylistMatch && !fields.stylistPreference) {
      fields.stylistPreference = stylistMatch;
    }

    const phoneMatch = text.match(/(?:\+359|0)\s?\d[\d\s]{7,}/);
    if (phoneMatch && !fields.contactNumber) {
      fields.contactNumber = phoneMatch[0].replace(/\s/g, "");
    }

    const dateMatch = this.parseDate(text);
    if (dateMatch && !fields.preferredTime) {
      fields.preferredTime = dateMatch.toISOString();
    }

    // Try to extract a name if it looks like one (Cyrillic words)
    if (!fields.customerName) {
      const namePatterns = [
        /казвам се (.+?)(?:\.|,|$)/i,
        /името ми е (.+?)(?:\.|,|$)/i,
        /аз съм (.+?)(?:\.|,|$)/i,
      ];
      for (const pattern of namePatterns) {
        const match = text.match(pattern);
        if (match) {
          fields.customerName = match[1].trim();
          break;
        }
      }
    }
  }

  private matchService(text: string): string | null {
    if (!text) return null;
    const lower = text.toLowerCase();
    for (const service of this.config.salon.services) {
      if (lower.includes(service.name.toLowerCase()) || lower.includes(service.id)) {
        return service.id;
      }
    }

    const keywords: Record<string, string> = {
      "подстригване": "haircut_women",
      "подстрижка": "haircut_women",
      "мъжко": "haircut_men",
      "дамско": "haircut_women",
      "боядис": "coloring",
      "кичур": "highlights",
      "изсуш": "blowdry",
      "четка": "blowdry",
      "прическа": "styling",
      "повод": "styling",
      "терапия": "treatment",
      "маска": "treatment",
    };

    for (const [keyword, serviceId] of Object.entries(keywords)) {
      if (lower.includes(keyword)) {
        return serviceId;
      }
    }
    return null;
  }

  private matchStylist(text: string | undefined): string | null {
    if (!text) return null;
    const lower = text.toLowerCase();
    for (const stylist of this.config.salon.stylists) {
      if (lower.includes(stylist.name.toLowerCase())) {
        return stylist.id;
      }
    }
    return null;
  }

  private parseDate(text: string): Date | null {
    if (!text) return null;
    const lower = text.toLowerCase();

    const now = new Date();

    if (lower.includes("днес")) {
      return now;
    }
    if (lower.includes("утре")) {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return tomorrow;
    }
    if (lower.includes("вдругиден")) {
      const dayAfter = new Date(now);
      dayAfter.setDate(dayAfter.getDate() + 2);
      return dayAfter;
    }

    const bgDays: Record<string, number> = {
      "понеделник": 1,
      "вторник": 2,
      "сряда": 3,
      "четвъртък": 4,
      "петък": 5,
      "събота": 6,
      "неделя": 0,
    };

    for (const [dayName, dayNum] of Object.entries(bgDays)) {
      if (lower.includes(dayName)) {
        const result = new Date(now);
        const diff = (dayNum - now.getDay() + 7) % 7 || 7;
        result.setDate(result.getDate() + diff);
        return result;
      }
    }

    // Try to extract a time
    const timeMatch = text.match(/(\d{1,2})[:\s]?(\d{2})?/);
    if (timeMatch) {
      const hours = parseInt(timeMatch[1], 10);
      const minutes = parseInt(timeMatch[2] || "0", 10);
      if (hours >= 8 && hours <= 20) {
        const result = new Date(now);
        result.setHours(hours, minutes, 0, 0);
        if (result <= now) {
          result.setDate(result.getDate() + 1);
        }
        return result;
      }
    }

    return null;
  }

  private getMissingFields(session: ConversationState): (keyof AppointmentFields)[] {
    return REQUIRED_FIELDS.filter(
      (field) => !session.collectedFields[field]
    );
  }

  private askForField(field: keyof AppointmentFields): string {
    const prompts: Record<keyof AppointmentFields, string> = {
      serviceType: `Каква услуга желаете? Предлагаме: ${this.scheduling.getServicesText()}`,
      preferredTime: "За кога желаете да запазите час?",
      stylistPreference: `Имате ли предпочитание към стилист? Нашите стилисти са: ${this.scheduling.getStylistsText()}`,
      customerName: "Моля, кажете ми вашето име.",
      contactNumber: "Моля, кажете ми телефонен номер за връзка.",
      email: "Моля, кажете ми имейл адрес за потвърждение.",
    };
    return prompts[field];
  }

  private buildConfirmationSummary(session: ConversationState): string {
    const fields = session.collectedFields;
    const service = this.config.salon.services.find(
      (s) => s.id === fields.serviceType
    );
    const stylist = this.config.salon.stylists.find(
      (s) => s.id === fields.stylistPreference
    );
    const time = fields.preferredTime
      ? this.formatDate(new Date(fields.preferredTime))
      : "неуточнено";

    return (
      `Нека потвърдим: ${fields.customerName}, ` +
      `${service?.name || fields.serviceType} ` +
      `при ${stylist?.name || fields.stylistPreference}, ` +
      `на ${time}. ` +
      `Телефон за връзка: ${fields.contactNumber}. ` +
      `Правилно ли е? Моля, потвърдете с 'да' или 'не'.`
    );
  }

  private async commitBooking(session: ConversationState): Promise<string> {
    const fields = session.collectedFields;

    const startTime = fields.preferredTime
      ? new Date(fields.preferredTime)
      : new Date();

    const appointment = await this.scheduling.bookAppointment(
      fields.customerName!,
      fields.contactNumber!,
      fields.serviceType!,
      fields.stylistPreference!,
      startTime,
      fields.email
    );

    if (!appointment) {
      return "За съжаление, избраният час вече не е свободен. Искате ли да изберем друг час?";
    }

    await this.notifications.sendConfirmation(appointment, "booked");

    return (
      `Часът ви е запазен успешно! ${appointment.serviceName} при ${appointment.stylistName} ` +
      `на ${this.formatDate(appointment.startTime)}. ` +
      `Ще получите потвърждение по SMS. Благодарим ви и ви очакваме!`
    );
  }

  private buildGreeting(): string {
    return this.getGreeting();
  }

  private isAffirmative(text: string): boolean {
    const lower = text.toLowerCase();
    return ["да", "да,", "точно", "вярно", "правилно", "потвърждавам", "абсолютно", "разбира се"].some(
      (w) => lower.includes(w)
    );
  }

  private isNegative(text: string): boolean {
    const lower = text.toLowerCase();
    return ["не", "не,", "грешно", "не е вярно", "не е правилно"].some((w) =>
      lower.includes(w)
    );
  }

  private formatDate(date: Date): string {
    const bgMonths = [
      "януари", "февруари", "март", "април", "май", "юни",
      "юли", "август", "септември", "октомври", "ноември", "декември",
    ];
    const day = date.getDate();
    const month = bgMonths[date.getMonth()];
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${day} ${month}, ${hours}:${minutes}`;
  }
}
