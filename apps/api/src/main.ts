import { createApp } from './app';
import { checkPort, portBusyMessage } from './common/port';
import { loadEnvFile, readConfig } from './config';

async function main() {
  loadEnvFile();
  const config = readConfig();
  try {
    await checkPort(config.PORT);
    const app = await createApp(config);
    await app.listen(config.PORT);
  } catch (e) { throw (e as { code?: string }).code === 'EADDRINUSE' ? new Error(portBusyMessage(config.PORT)) : e; }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
