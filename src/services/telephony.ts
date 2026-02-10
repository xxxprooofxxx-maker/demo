import { Request, Response } from "express";
import { AppConfig } from "../config";
import { ConversationManager } from "./conversation";
import { logger } from "../logger";
import { CallLog } from "../types";

export class TelephonyHandler {
  private config: AppConfig;
  private conversation: ConversationManager;
  private callLogs: CallLog[] = [];

  constructor(config: AppConfig, conversation: ConversationManager) {
    this.config = config;
    this.conversation = conversation;
  }

  /**
   * Handle incoming call - returns TwiML for Twilio webhook
   */
  handleIncomingCall(_req: Request, res: Response): void {
    const greeting = this.conversation.getGreeting();

    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">${this.escapeXml(greeting)}</Say>
  <Gather input="speech" language="${this.config.language.speechToText}" speechTimeout="auto" action="/voice/process" method="POST">
    <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">Слушам ви.</Say>
  </Gather>
  <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">Не чух нищо. Моля, обадете се отново. Довиждане!</Say>
</Response>`;

    res.type("text/xml");
    res.send(twiml);
  }

  /**
   * Process speech input from caller
   */
  async handleSpeechInput(req: Request, res: Response): Promise<void> {
    const callSid = req.body.CallSid || "unknown";
    const speechResult = req.body.SpeechResult || "";
    const confidence = parseFloat(req.body.Confidence || "0");

    logger.info("Speech received", { callSid, speechResult, confidence });

    if (confidence < 0.4 || !speechResult) {
      const twiml = this.buildGatherTwiml(
        "Съжалявам, не ви разбрах добре. Моля, повторете."
      );
      res.type("text/xml");
      res.send(twiml);
      return;
    }

    try {
      const response = await this.conversation.processInput(callSid, speechResult);
      const isEnding = this.isGoodbyeResponse(response);

      if (isEnding) {
        const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">${this.escapeXml(response)}</Say>
  <Hangup/>
</Response>`;
        res.type("text/xml");
        res.send(twiml);
        this.logCall(callSid, req.body.From || "", response);
        this.conversation.endSession(callSid);
      } else {
        const twiml = this.buildGatherTwiml(response);
        res.type("text/xml");
        res.send(twiml);
      }
    } catch (error) {
      logger.error("Error processing speech", { callSid, error });
      const twiml = this.buildGatherTwiml(
        "Съжалявам, възникна проблем. Моля, повторете."
      );
      res.type("text/xml");
      res.send(twiml);
    }
  }

  /**
   * Handle call status updates
   */
  handleStatusCallback(req: Request, res: Response): void {
    const callSid = req.body.CallSid;
    const status = req.body.CallStatus;

    logger.info("Call status update", { callSid, status });

    if (status === "completed" || status === "failed" || status === "no-answer") {
      this.conversation.endSession(callSid);
    }

    res.sendStatus(200);
  }

  getCallLogs(): CallLog[] {
    return this.callLogs;
  }

  private buildGatherTwiml(message: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" language="${this.config.language.speechToText}" speechTimeout="auto" action="/voice/process" method="POST">
    <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">${this.escapeXml(message)}</Say>
  </Gather>
  <Say language="${this.config.language.textToSpeech}" voice="Google.bg-BG-Standard-A">Не чух нищо. Моля, обадете се отново. Довиждане!</Say>
</Response>`;
  }

  private isGoodbyeResponse(response: string): boolean {
    const endings = ["Благодарим", "Довиждане", "ви очакваме", "Благодаря"];
    return endings.some((e) => response.includes(e) && !response.includes("?"));
  }

  private logCall(callSid: string, callerNumber: string, lastResponse: string): void {
    const session = this.conversation.getOrCreateSession(callSid);
    const log: CallLog = {
      callSid,
      callerNumber,
      intent: session.intent,
      outcome: this.determineOutcome(lastResponse),
      timestamp: new Date(),
      duration: 0,
    };
    this.callLogs.push(log);
    logger.info("Call logged", log);
  }

  private determineOutcome(response: string): CallLog["outcome"] {
    if (response.includes("запазен успешно")) return "booked";
    if (response.includes("отменена успешно")) return "cancelled";
    if (response.includes("преместен")) return "rescheduled";
    if (response.includes("работно време") || response.includes("услуги")) return "inquiry_answered";
    return "incomplete";
  }

  private escapeXml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }
}
