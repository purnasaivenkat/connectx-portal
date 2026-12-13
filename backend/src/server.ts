import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeAllSseStreams, purgeExpiredHackathons } from './modules/operations.routes.js';
import { getActiveEmailProvider } from './services/emailTransport.js';
import { dispatchDailyDigestEmails, dispatchDueScheduledCampaigns } from './services/notificationService.js';
import { getSystemSetting, setSystemSetting, type EmailPreferencesConfig } from './services/systemSettingsService.js';

const app = createApp();

let lastDigestDate = '';

function getPortalDateHour(tz: string): { dateStr: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const byType = new Map(parts.map((p) => [p.type, p.value]));
  const dateStr = `${byType.get('year')}-${byType.get('month')}-${byType.get('day')}`;
  const hour = Number(byType.get('hour') ?? 0) % 24;
  return { dateStr, hour };
}

async function runPeriodicMaintenance() {
  try {
    const purged = await purgeExpiredHackathons();
    if (purged > 0) {
      console.info(`[ConnectX Scheduler] Auto-closed & removed ${purged} expired hackathon(s).`);
    }
  } catch (err) {
    console.warn('[ConnectX Scheduler] Hackathon cleanup skipped:', err);
  }

  try {
    const sentCampaigns = await dispatchDueScheduledCampaigns();
    if (sentCampaigns > 0) {
      console.info(`[ConnectX Scheduler] Dispatched ${sentCampaigns} due scheduled campaign(s).`);
    }
  } catch (err) {
    console.warn('[ConnectX Scheduler] Scheduled campaign dispatch skipped:', err);
  }

  try {
    const prefs = await getSystemSetting<EmailPreferencesConfig & { lastDigestDispatchedDate?: string }>(
      'email_preferences'
    );
    if (prefs?.digestEnabled !== false && prefs?.deliveryMode !== 'immediate') {
      const { dateStr, hour } = getPortalDateHour(env.appTimezone);
      const persistedDate = prefs?.lastDigestDispatchedDate || lastDigestDate;
      const targetHour = Number(prefs?.digestHour ?? 18);
      if (hour >= targetHour && persistedDate !== dateStr) {
        const res = await dispatchDailyDigestEmails();
        if (res.failedCount === 0 || res.studentsEmailed > 0) {
          lastDigestDate = dateStr;
          await setSystemSetting('email_preferences', { ...prefs, lastDigestDispatchedDate: dateStr }).catch(
            () => {}
          );
        }
        if (res.studentsEmailed > 0) {
          console.info(
            `[ConnectX Scheduler] Daily digest sent to ${res.studentsEmailed} student(s) (${res.itemsBundled} items).`
          );
        }
      }
    }
  } catch (err) {
    console.warn('[ConnectX Scheduler] Daily digest check skipped:', err);
  }
}

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(
    `ConnectX Backend listening on http://0.0.0.0:${env.port} (env=${env.nodeEnv}, email=${getActiveEmailProvider()})`
  );
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

let maintenanceTimer: ReturnType<typeof setInterval> | null = null;
if (env.nodeEnv !== 'test') {
  void runPeriodicMaintenance();
  maintenanceTimer = setInterval(() => {
    void runPeriodicMaintenance();
  }, 15 * 60 * 1000);
}

let isShuttingDown = false;
function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`[ConnectX Backend] Received ${signal}, draining connections...`);
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
    maintenanceTimer = null;
  }
  closeAllSseStreams();
  const forceExit = setTimeout(() => {
    console.warn('[ConnectX Backend] Shutdown timeout reached; forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExit.unref?.();
  server.close(() => {
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[ConnectX Backend] Unhandled rejection:', reason);
});
