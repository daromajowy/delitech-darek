import { useRef, useState } from 'react';
import { Icon, Tool } from './components';
import './studio-logo.css';

export function StudioLogo({ logo, busy, change }: {
  logo?: string; busy: boolean; change: (file?: File) => Promise<void>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const update = async (file?: File) => {
    setError('');
    try { await change(file); }
    catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się dodać logo.'); }
  };
  const label = logo ? 'Zmień logo pracowni' : 'Dodaj logo pracowni';
  return <div className="studio-logo">
    <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Plik logo pracowni"
      onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void update(file);
      }}/>
    <button type="button" className="quiet" disabled={busy} aria-label={label}
      title={label + ' · PNG, JPG lub WebP do 5 MB'} onClick={() => picker.current?.click()}>
      {logo ? <img src={logo} alt=""/> : <Icon name="Image" size={16}/>}
      {logo ? 'Zmień logo' : 'Dodaj logo pracowni'}
    </button>
    {logo && <Tool icon="Trash2" label="Usuń logo pracowni" disabled={busy} onClick={() => void update()}/>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
