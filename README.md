# Hair Salon Phone Receptionist (Телефонен рецепционист за фризьорски салон)

AI-powered phone receptionist for a Bulgarian hair salon. Handles appointment booking, rescheduling, cancellation, and service inquiries entirely in Bulgarian via voice calls.

## Features

- **Bulgarian-only voice interaction** - Speech-to-text and text-to-speech in Bulgarian (bg-BG)
- **Appointment management** - Book, reschedule, and cancel appointments
- **Real-time availability** - Checks stylist availability and prevents double-booking
- **Intent detection** - Understands caller intent from natural Bulgarian speech
- **SMS & email confirmations** - Sends booking confirmations via Twilio SMS and SMTP email
- **Service & stylist info** - Provides pricing, duration, and stylist specialty information
- **Opening hours** - Communicates business hours to callers
- **Call logging** - Tracks call outcomes for analytics

## Architecture

```
Twilio Voice → /voice/incoming → TelephonyHandler
                                      ↓
                              ConversationManager
                              (intent detection,
                               field collection,
                               Bulgarian NLU)
                                      ↓
                          SchedulingService ← Calendar
                                      ↓
                          NotificationService → SMS/Email
```

## Setup

1. Copy `.env.example` to `.env` and fill in your credentials
2. Install dependencies: `npm install`
3. Build: `npm run build`
4. Start: `npm start`

For development: `npm run dev`

## Twilio Configuration

Configure your Twilio phone number webhooks:
- **Voice webhook**: `https://your-domain.com/voice/incoming` (POST)
- **Status callback**: `https://your-domain.com/voice/status` (POST)

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/voice/incoming` | POST | Twilio voice webhook |
| `/voice/process` | POST | Speech processing webhook |
| `/voice/status` | POST | Call status callback |
| `/api/services` | GET | List available services |
| `/api/stylists` | GET | List stylists |
| `/api/hours` | GET | Get opening hours |
| `/api/availability` | GET | Check available time slots |
| `/api/logs` | GET | View call logs |
| `/health` | GET | Health check |

## Services Offered

| Service | Duration | Price |
|---|---|---|
| Дамско подстригване | 45 min | 35 лв |
| Мъжко подстригване | 30 min | 20 лв |
| Боядисване | 120 min | 80 лв |
| Кичури | 90 min | 70 лв |
| Изсушаване с четка | 30 min | 25 лв |
| Прическа за повод | 60 min | 50 лв |
| Терапия за коса | 45 min | 40 лв |
