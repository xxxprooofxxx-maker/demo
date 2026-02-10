import express from "express";
import { loadConfig } from "./config";
import { SchedulingService } from "./services/scheduling";
import { ConversationManager } from "./services/conversation";
import { NotificationService } from "./services/notifications";
import { TelephonyHandler } from "./services/telephony";
import { logger } from "./logger";

function main(): void {
  const config = loadConfig();
  const app = express();

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // Initialize services
  const scheduling = new SchedulingService(config);
  const notifications = new NotificationService(config);
  const conversation = new ConversationManager(config, scheduling, notifications);
  const telephony = new TelephonyHandler(config, conversation);

  // Twilio voice webhooks
  app.post("/voice/incoming", (req, res) => telephony.handleIncomingCall(req, res));
  app.post("/voice/process", (req, res) => telephony.handleSpeechInput(req, res));
  app.post("/voice/status", (req, res) => telephony.handleStatusCallback(req, res));

  // API endpoints for management
  app.get("/api/services", (_req, res) => {
    res.json(config.salon.services);
  });

  app.get("/api/stylists", (_req, res) => {
    res.json(config.salon.stylists);
  });

  app.get("/api/hours", (_req, res) => {
    res.json(config.salon.openingHours);
  });

  app.get("/api/availability", async (req, res) => {
    const { date, service, stylist } = req.query;
    if (!date || !service) {
      res.status(400).json({ error: "date and service query params required" });
      return;
    }
    const slots = await scheduling.checkAvailability(
      new Date(date as string),
      service as string,
      stylist as string | undefined
    );
    res.json(slots);
  });

  app.get("/api/logs", (_req, res) => {
    res.json(telephony.getCallLogs());
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "hairsalon-receptionist" });
  });

  // Start server
  app.listen(config.server.port, config.server.host, () => {
    logger.info(
      `${config.salon.name} phone receptionist running on ${config.server.host}:${config.server.port}`
    );
    logger.info(`Language: ${config.language.primary}`);
    logger.info(`Services: ${config.salon.services.length}`);
    logger.info(`Stylists: ${config.salon.stylists.length}`);
  });
}

main();
