import type { token_purpose } from './types';
export interface Template { subject: string; body: string; token?: token_purpose }

/** Varsayılan metinler. email_templates tablosundaki satır (önce etkinliğin, sonra genel) bunların yerine geçer. */
export const DEFAULT_TEMPLATES: Record<string, Template> = {
  account_activation: {
    token: 'activation', subject: 'Hesabını etkinleştir',
    body: 'Merhaba {{ad}},\n\nBAÜN Game Jam hesabını etkinleştirmek ve şifreni belirlemek için bu bağlantıyı aç:\n{{baglanti}}\n\nBağlantı 48 saat geçerli ve bir kez kullanılabilir. Bu hesabı sen istemediysen e-postayı yok sayabilirsin.',
  },
  password_reset: {
    token: 'password_reset', subject: 'Şifreni sıfırla',
    body: 'Merhaba {{ad}},\n\nYeni şifre belirlemek için bu bağlantıyı aç:\n{{baglanti}}\n\nBağlantı 1 saat geçerli ve bir kez kullanılabilir. Bu isteği sen yapmadıysan şifren değişmedi, bir şey yapman gerekmiyor.',
  },
  account_exists: {
    token: 'password_reset', subject: 'Zaten bir hesabın var',
    body: 'Merhaba {{ad}},\n\nBu e-posta ile yeniden kayıt olunmak istendi, ama zaten bir hesabın var. Şifreni unuttuysan bu bağlantıyla yenisini belirleyebilirsin:\n{{baglanti}}\n\nBağlantı 1 saat geçerli. Kaydı sen denemediysen bir şey yapman gerekmiyor.',
  },
};
export const TOKEN_HOURS: Record<token_purpose, number> = { activation: 48, password_reset: 1 };

export const render = (text: string, vars: Record<string, string>) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
