import http from "http";
import app from "./app";
import { logger } from "./lib/logger";
import { runAutoExamSchedulerTick } from "./services/auto-exam";
import { runMonitorAgentSchedulerTick } from "./services/ai-monitor-agent";
import { runEduReminderSchedulerTick } from "./services/edu-reminders";
import { attachDuelsWebSocketServer } from "./services/duels-ws";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = http.createServer(app);
attachDuelsWebSocketServer(server);

server.listen(port, () => {
  logger.info({ port }, "Server listening");

  // Run auto-exam, AI monitor & Edu reminders ticks every 60 seconds (initial run after 15 seconds)
  setTimeout(() => {
    void runAutoExamSchedulerTick();
    void runMonitorAgentSchedulerTick();
    void runEduReminderSchedulerTick();
    setInterval(() => {
      void runAutoExamSchedulerTick();
      void runMonitorAgentSchedulerTick();
      void runEduReminderSchedulerTick();
    }, 60 * 1000);
  }, 15 * 1000);
});

server.on("error", (err) => {
  logger.error({ err }, "Error listening on port");
  process.exit(1);
});
