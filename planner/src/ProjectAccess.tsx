import { useEffect, useRef, useState } from 'react';
import { ApiError, isDemo, request } from './api';
import { Icon } from './components';
import './project-access.css';

type Access = {owner: boolean; asSupport: boolean; shared: boolean; version: number};
const status = (id: string) => request<Access>('project-access&id=' + encodeURIComponent(id));
const denied = (e: unknown) => e instanceof ApiError && [401,403,404,419].includes(e.status);

// The server authorizes each operation independently. Refresh an open support
// view as well, so previously loaded data does not stay on screen after revocation.
export function useBackofficeAccess(id: string | undefined, admin: boolean) {
  const [access,setAccess] = useState<{id: string; support: boolean; closed: boolean}>();
  useEffect(() => {
    if (!admin || !id || isDemo) return;
    let active = true;
    let checking = false;
    const verify = async () => {
      if (!active || checking) return;
      checking = true;
      try {
        const value = await status(id);
        if (active) setAccess({id,support:value.asSupport,closed:false});
      } catch (e) {
        if (active && denied(e)) {
          active = false;
          setAccess({id,support:false,closed:true});
          if (sessionStorage.getItem('knx-last-project') === id) sessionStorage.removeItem('knx-last-project');
        }
      } finally { checking = false; }
    };
    void verify();
    const timer = window.setInterval(verify,15000);
    window.addEventListener('focus',verify);
    window.addEventListener('pageshow',verify);
    document.addEventListener('visibilitychange',verify);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus',verify);
      window.removeEventListener('pageshow',verify);
      document.removeEventListener('visibilitychange',verify);
    };
  },[admin,id]);
  return access?.id === id ? access : undefined;
}

export function ProjectAccess({ id, name }: { id: string; name: string }) {
  const [access,setAccess] = useState<Access>();
  const [confirm,setConfirm] = useState(false);
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState('');
  const [refresh,setRefresh] = useState(0);
  const sending = useRef(false);
  useEffect(() => {
    if (isDemo) return;
    let active = true;
    status(id).then(a => { if (active) setAccess(a); }).catch(() => {
      if (active) setMessage('Nie udało się potwierdzić dostępu. Sprawdź ponownie.');
    });
    return () => {active = false;};
  },[id,refresh]);
  if (isDemo) return null;
  const decide = async (allow: boolean) => {
    if (!access?.owner || sending.current) return;
    sending.current = true;
    setPending(true);
    setMessage('');
    try {
      const updated = await request<Access>('set-project-access','PUT',{id,allow,version:access.version});
      setAccess(updated);
      setMessage(updated.shared ? 'Dostęp do edycji został włączony.' : 'Dostęp administratorów został cofnięty.');
    } catch (e) {
      setAccess(undefined);
      setMessage(e instanceof ApiError && e.status === 409
        ? 'Dostęp zmieniono w innym oknie. Sprawdź aktualny stan.' : 'Nie udało się potwierdzić zmiany. Sprawdź aktualny stan.');
      setRefresh(r => r+1);
    } finally { setConfirm(false); setPending(false); sending.current = false; }
  };
  return <section className="support-access" aria-label="Dostęp Delitech" aria-busy={pending}>
    <header><Icon name="ShieldCheck" size={19}/><strong>Dostęp Delitech</strong>
      {access && <span data-on={access.shared}>{access.shared ? 'Udostępniono' : 'Wyłączony'}</span>}</header>
    {!access && !message && <p>Sprawdzanie dostępu…</p>}
    {access && (access.owner ? <>
      <p>{access.shared
        ? 'Administratorzy Delitech mogą przeglądać i edytować ten projekt oraz pobierać jego pliki, briefy i poprzednie wersje. Cofnięcie dostępu nie usuwa pobranych kopii.'
        : 'Administratorzy Delitech nie mają dostępu do tego projektu. Tylko Ty możesz go udostępnić i cofnąć zgodę.'}</p>
      {access.shared
        ? <button className="outline" type="button" disabled={pending} onClick={() => decide(false)}>Cofnij dostęp Delitech</button>
        : confirm ? <>
          <p>Udostępnić projekt „{name}” wszystkim administratorom Delitech? Będą mogli edytować projekt i pobierać pliki, briefy oraz historię wersji do czasu cofnięcia zgody.</p>
          <div className="row"><button className="outline" type="button" disabled={pending} onClick={() => setConfirm(false)}>Anuluj</button>
            <button type="button" className="primary" disabled={pending} onClick={() => decide(true)}>Potwierdź udostępnienie</button></div>
        </> : <button className="outline" type="button" onClick={() => {setMessage('');setConfirm(true);}}>Udostępnij projekt Delitech</button>}
    </> : <p>{access.asSupport ? 'Edytujesz projekt za zgodą właściciela.' : 'Pracujesz jako współpracownik.'} Tylko właściciel zarządza dostępem Delitech.</p>)}
    {message && <p role="status">{message}</p>}
    {!access && message && <button type="button" className="outline" onClick={() => {setMessage(''); setRefresh(r => r+1);}}>Sprawdź ponownie</button>}
  </section>;
}
