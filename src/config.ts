// All settings come from environment variables (see .env.example).
// If LINQ_API_KEY is missing we run in MOCK mode: nothing is sent to Linq,
// messages are printed instead. That is how the simulator works.

import fs from 'node:fs';

// Load a local .env file if there is one (Node 20.12+ has this built in).
if (fs.existsSync('.env')) (process as any).loadEnvFile?.('.env');

export const config = {
  port: Number(process.env.PORT || 3000),

  // Linq Partner API
  linqApiKey: process.env.LINQ_API_KEY || '',
  linqBaseUrl: process.env.LINQ_BASE_URL || 'https://api.linqapp.com/api/partner/v3',
  // Signing secret you get back when you create the webhook subscription (starts with whsec_)
  linqWebhookSecret: process.env.LINQ_WEBHOOK_SECRET || '',
  // The Hotline number people text (shown in help + the referral line). E.164, e.g. +12025551234
  hotlineNumber: process.env.HOTLINE_NUMBER || '+1 (555) 010-HOHO',

  // Optional: makes replies warmer and reads messy wish lists. Bot works fine without it.
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',

  // SQLite file. Use ":memory:" for a throwaway database.
  databasePath: process.env.DATABASE_PATH || 'hohohotline.db',

  // How often the reminder/reveal clock ticks on the server (minutes)
  tickMinutes: Number(process.env.TICK_MINUTES || 30),
  // Secret for the /cron/tick URL (any random string). Leave empty to turn that URL off.
  cronSecret: process.env.CRON_SECRET || '',
};

export const isMockMode = () => !config.linqApiKey;
