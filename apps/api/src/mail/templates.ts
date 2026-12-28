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
  application_received: { subject: '{{etkinlik}}: başvurun alındı', body: 'Merhaba {{ad}},\n\n{{etkinlik}} başvurun bize ulaştı. Başvuru süresi bitene kadar bilgilerini güncelleyebilir, sonucu panelinden takip edebilirsin:\n{{adres}}/panel' },
  application_accepted: { subject: '{{etkinlik}}: kabul edildin', body: 'Merhaba {{ad}},\n\n{{etkinlik}} için kabul edildin. Yerini ayırmamız için katılımını {{son_tarih}} tarihine kadar panelinden onaylaman gerekiyor:\n{{adres}}/panel\n\nSüre dolarsa yerin yedek listedeki bir adaya geçer. Katılamayacaksan lütfen daveti reddet, böylece sıradaki kişiye haber verebiliriz.' },
  application_waitlisted: { subject: '{{etkinlik}}: yedek listedesin', body: 'Merhaba {{ad}},\n\n{{etkinlik}} için yedek listeye alındın. Bir yer boşalır ve sıra sana gelirse e-posta göndereceğiz. Durumunu panelinden takip edebilirsin:\n{{adres}}/panel' },
  application_rejected: { subject: '{{etkinlik}} başvurunun sonucu', body: 'Merhaba {{ad}},\n\n{{etkinlik}} için bu kez sana yer ayıramadık. Emeğin için teşekkür ederiz. Sonraki etkinliklere yeniden başvurabilirsin; daha önce başvurmuş olman değerlendirmede dikkate alınır.' },
  invitation_expired: { subject: '{{etkinlik}}: davetinin süresi doldu', body: 'Merhaba {{ad}},\n\n{{etkinlik}} daveti süresi içinde onaylanmadığı için yerin yedek listeye açıldı. Bunun bir yanlışlık olduğunu düşünüyorsan etkinlik sayfasındaki iletişim adresine yazabilirsin.' },
  training_changed: { subject: '{{etkinlik}}: {{egitim}} programı değişti', body: 'Merhaba {{ad}},\n\n{{egitim}} eğitiminin programı değişti.\n\n{{degisiklik}}\n\nGüncel program:\n{{adres}}/kamp/{{etkinlik_id}}' },
  training_cancelled: { subject: '{{etkinlik}}: {{egitim}} iptal edildi', body: 'Merhaba {{ad}},\n\n{{tarih}} tarihindeki {{egitim}} eğitimi iptal edildi.\n\nGüncel program:\n{{adres}}/kamp/{{etkinlik_id}}' },
  attendance_warning: { subject: '{{etkinlik}}: devam durumun', body: 'Merhaba {{ad}},\n\nDevam oranın %{{oran}} oldu. Etkinliği tamamlamış sayılmak için en az %{{sinir}} gerekiyor. Bir yanlışlık varsa eğitmenine veya organizatöre yaz.\n\nAyrıntılar:\n{{adres}}/kamp/{{etkinlik_id}}?bolum=devam' },
  team_assigned: { subject: '{{etkinlik}}: takımın belli oldu', body: 'Merhaba {{ad}},\n\n{{etkinlik}} için {{takim}} takımındasın. Takım arkadaşlarını ve çalışma alanını burada görebilirsin:\n{{adres}}/kamp/{{etkinlik_id}}?bolum=yarisma' },
  deadline_extended: { subject: '{{etkinlik}}: teslim süresi uzatıldı', body: 'Merhaba {{ad}},\n\nOyununu artık {{son_tarih}} tarihine kadar teslim edebilirsin.\n\nGerekçe: {{gerekce}}\n\nTakım alanın:\n{{adres}}/kamp/{{etkinlik_id}}?bolum=yarisma' },
};
export const TOKEN_HOURS: Record<token_purpose, number> = { activation: 48, password_reset: 1 };

export const render = (text: string, vars: Record<string, string>) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
