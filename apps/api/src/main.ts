import { createApp } from './app';
import { loadEnvFile, readConfig } from './config';

async function main() {
  loadEnvFile();
  const config = readConfig();
  const app = await createApp(config);
  await app.listen(config.PORT);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
