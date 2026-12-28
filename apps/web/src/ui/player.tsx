import { useState } from 'react';
import { errorText, get } from '../lib/api';

/** Oyun ancak istenince yüklenir. sandbox içinde allow-same-origin yoktur: oyun, sitenin oturumuna ve verilerine ulaşamaz. */
export function Player({ path, name }: { path: string; name: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  async function start() { setError(''); try { setUrl((await get<{ url: string }>(path)).url); } catch (e) { setError(errorText(e)); } }
  if (url) return <div className="player"><iframe src={url} title={`${name} oyunu`} sandbox="allow-scripts allow-pointer-lock" allow="fullscreen" referrerPolicy="no-referrer" /><p>Klavye çalışmıyorsa oyunun içine bir kez tıkla. Oyunu bir yarışma ekibi hazırladı; içine şifreni veya kişisel bilgini yazma.</p></div>;
  return <><button className="btn btn-main" onClick={start}>Tarayıcıda oyna</button>{error && <p role="alert" className="note note-error">{error}</p>}</>;
}
