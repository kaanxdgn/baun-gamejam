import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { Failure, Loading } from '../ui/parts';

export function Privacy() {
  const q = useQuery({ queryKey: ['privacy'], queryFn: () => get<{ transcriptMonths: number; applicantMonths: number; mailMonths: number }>('/public/privacy') });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const p = q.data;
  return <div className="wrap wrap-text"><h1>Gizlilik</h1><p>Bu platform yalnızca kamp ve yarışmayı yürütmek için gereken bilgileri toplar. Bilgiler satılmaz, reklam için kullanılmaz ve sitede izleme aracı yoktur.</p>
    <h2>Ne topluyoruz, kim görüyor?</h2><ul className="lines"><li><div><b>Başvuru bilgileri ve transkript</b><span>Yalnızca o etkinliğin organizatörleri görür. Seçim için kullanılır.</span></div></li><li><div><b>Yoklama ve değerlendirme kayıtları</b><span>Sen, eğitmenlerin ve organizatörler görür.</span></div></li><li><div><b>Adın, takımın ve oyunun</b><span>Yarışmanın kalıcı sayfasında herkese açıktır.</span></div></li><li><div><b>Paylaşımların</b><span>“Herkese açık” işaretlemediysen yalnızca etkinliğin üyeleri görür. Fotoğraf ve videolardaki konum bilgisi yüklerken silinir.</span></div></li><li><div><b>GitHub kullanıcı adın</b><span>Yazdıysan, herkese açık profil özetin değerlendirme sırasında GitHub’dan okunur.</span></div></li></ul>
    <h2>Ne kadar saklıyoruz?</h2><dl className="facts"><dt>Transkript</dt><dd>Sonuçlardan {p.transcriptMonths} ay sonra silinir</dd><dt>Başvuru bilgileri</dt><dd>Sonuçlardan {p.applicantMonths} ay sonra kişisel bilgiler silinir, yalnızca sayılar kalır</dd><dt>E-posta kayıtları</dt><dd>{p.mailMonths} ay sonra silinir</dd><dt>Oturumlar</dt><dd>Kapandıktan 30 gün sonra silinir</dd><dt>İşlem kayıtları</dt><dd>Güvenlik için değiştirilemez biçimde saklanır</dd><dt>Hakedişler</dt><dd>Mali kayıt olduğu için silinmez</dd></dl>
    <h2>Haklarını nasıl kullanırsın?</h2><p>Profil sayfandaki “Verilerim” bölümünden verilerini indirebilir veya hesabını silebilirsin. Çerez olarak yalnızca oturumunu açık tutan zorunlu çerezi kullanırız.</p></div>;
}
