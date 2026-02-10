export interface AppConfig {
  server: {
    port: number;
    host: string;
  };
  twilio: {
    accountSid: string;
    authToken: string;
    phoneNumber: string;
  };
  google: {
    credentials: string;
    calendarId: string;
  };
  smtp: {
    host: string;
    port: number;
    user: string;
    pass: string;
    from: string;
  };
  salon: {
    name: string;
    openingHours: Record<string, { open: string; close: string }>;
    services: ServiceDefinition[];
    stylists: StylistDefinition[];
  };
  language: {
    primary: string;
    speechToText: string;
    textToSpeech: string;
  };
}

export interface ServiceDefinition {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface StylistDefinition {
  id: string;
  name: string;
  specialties: string[];
}

function env(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export function loadConfig(): AppConfig {
  return {
    server: {
      port: parseInt(env("PORT", "3000"), 10),
      host: env("HOST", "0.0.0.0"),
    },
    twilio: {
      accountSid: env("TWILIO_ACCOUNT_SID", ""),
      authToken: env("TWILIO_AUTH_TOKEN", ""),
      phoneNumber: env("TWILIO_PHONE_NUMBER", ""),
    },
    google: {
      credentials: env("GOOGLE_APPLICATION_CREDENTIALS", ""),
      calendarId: env("GOOGLE_CALENDAR_ID", ""),
    },
    smtp: {
      host: env("SMTP_HOST", ""),
      port: parseInt(env("SMTP_PORT", "587"), 10),
      user: env("SMTP_USER", ""),
      pass: env("SMTP_PASS", ""),
      from: env("SMTP_FROM", "salon@example.com"),
    },
    salon: {
      name: env("SALON_NAME", "Салон за красота"),
      openingHours: {
        monday: { open: "09:00", close: "19:00" },
        tuesday: { open: "09:00", close: "19:00" },
        wednesday: { open: "09:00", close: "19:00" },
        thursday: { open: "09:00", close: "19:00" },
        friday: { open: "09:00", close: "19:00" },
        saturday: { open: "10:00", close: "17:00" },
        sunday: { open: "closed", close: "closed" },
      },
      services: [
        { id: "haircut_women", name: "Дамско подстригване", durationMinutes: 45, price: 35 },
        { id: "haircut_men", name: "Мъжко подстригване", durationMinutes: 30, price: 20 },
        { id: "coloring", name: "Боядисване", durationMinutes: 120, price: 80 },
        { id: "highlights", name: "Кичури", durationMinutes: 90, price: 70 },
        { id: "blowdry", name: "Изсушаване с четка", durationMinutes: 30, price: 25 },
        { id: "styling", name: "Прическа за повод", durationMinutes: 60, price: 50 },
        { id: "treatment", name: "Терапия за коса", durationMinutes: 45, price: 40 },
      ],
      stylists: [
        { id: "maria", name: "Мария", specialties: ["coloring", "highlights", "treatment"] },
        { id: "ivana", name: "Ивана", specialties: ["haircut_women", "styling", "blowdry"] },
        { id: "georgi", name: "Георги", specialties: ["haircut_men", "haircut_women"] },
        { id: "elena", name: "Елена", specialties: ["coloring", "highlights", "styling", "treatment"] },
      ],
    },
    language: {
      primary: "bg",
      speechToText: "bg-BG",
      textToSpeech: "bg-BG",
    },
  };
}
