import { createServer } from 'node:net';

/** Kapıyı dinleyen süreci kapatan komut. */
export const stopCommand = (port: number, platform: string = process.platform) =>
  platform === 'win32' ? `Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess` : `kill $(lsof -tiTCP:${port} -sTCP:LISTEN)`;

export const portBusyMessage = (port: number, platform?: string) => `
SUNUCU BAŞLAMADI: ${port} kapısı dolu.
Büyük olasılıkla daha önce başlattığın sunucu hâlâ çalışıyor. Site eski ayarlarla çalışmayı sürdürür; örneğin yeni e-posta ayarı geçerli olmaz.

Eski sunucuyu kapat:
  ${stopCommand(port, platform)}
Sonra yeniden başlat:
  npm run dev:api${(platform ?? process.platform) === 'win32' ? '' : '\nKapanmazsa ilk komutta kill yerine kill -9 yaz.'}
`;

/** Kapı doluysa EADDRINUSE ile reddedilir. Uygulama açılmadan bakılır; yoksa ekranda önce "başladı" yazıp sonra kapanırdı. */
export const checkPort = (port: number) => new Promise<void>((resolve, reject) => {
  const s = createServer().once('error', reject);
  s.listen(port, () => s.close(() => resolve()));
});
/** Yanıt beklenmez; Ctrl+Z ile dondurulmuş sunucu da kapıyı tutar. */
export const isPortBusy = (port: number) => checkPort(port).then(() => false, (e: { code?: string }) => e.code === 'EADDRINUSE');
