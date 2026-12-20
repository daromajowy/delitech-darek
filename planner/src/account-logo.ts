import { request } from './api';
import { prepareStudioLogo } from './studio-logo';

function bindLogoSettings(root: HTMLElement) {
  const file = root.querySelector('input')!;
  const image = root.querySelector('img')!;
  const choose = root.querySelector<HTMLButtonElement>('[data-pick]')!;
  const remove = root.querySelector<HTMLButtonElement>('[data-remove]')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  async function change(input: File | null) {
    if (choose.disabled) return;
    choose.disabled = remove.disabled = true;
    status.textContent = 'Zapisywanie…';
    try {
      const studioLogo = input ? await prepareStudioLogo(input, 80000) : null;
      const result = await request<{ saved: boolean }>('account-logo', 'PUT', studioLogo ? { studioLogo } : { remove: true });
      if (!result.saved) throw new Error('Nie udało się potwierdzić zapisu. Odśwież profil.');
      if (studioLogo) image.src = studioLogo;
      else image.removeAttribute('src');
      image.hidden = remove.hidden = !studioLogo;
      choose.textContent = studioLogo ? 'Zmień logo' : 'Dodaj logo';
      status.textContent = studioLogo ? 'Zapisano logo dla nowych projektów.' : 'Usunięto domyślne logo.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Nie udało się zapisać logo. Spróbuj ponownie.';
    } finally {
      choose.disabled = remove.disabled = false;
      if (!input) choose.focus();
    }
  }
  choose.disabled = remove.disabled = false;
  choose.onclick = () => file.click();
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected) void change(selected);
  };
  remove.onclick = () => {
    if (confirm('Usunąć logo dla nowych projektów? Dotychczasowe projekty zachowają swoje logo.')) void change(null);
  };
}

const settings = document.getElementById('logo-pracowni');
if (settings) bindLogoSettings(settings);
