import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const demoMode = (process.env.DEMO_MODE ?? '1') !== '0';

const app = createApp({
  demoMode,
  staticDir: path.resolve(here, '../../web/dist'),
  databasePath: process.env.DATABASE_PATH ?? './data/datashadow.db',
  adminToken: process.env.ADMIN_TOKEN,
});

app.listen(port, () => {
  // Deliberately logs no request data.
  console.log(`DataShadow server listening on http://localhost:${port} (demoMode=${demoMode})`);
});
