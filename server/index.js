import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const app = createApp();

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`ForToken stadium tickets listening on http://0.0.0.0:${port}`);
});

const shutdown = () => {
  server.close(() => process.exit(0));
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
