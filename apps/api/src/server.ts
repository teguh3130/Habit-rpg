import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/db.js";

const server = createApp().listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}/api/v1`));
const shutdown = () => server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
