import { useEffect, useLayoutEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const key = 'knx-planner-theme';
type Theme = 'dark' | 'light';

function savedTheme(): Theme {
  try {
    return localStorage.getItem(key) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function usePlannerTheme() {
  const [theme, setTheme] = useState<Theme>(savedTheme);

  useLayoutEffect(() => {
    document.documentElement.dataset.plannerTheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#e5e7e8' : '#282a2c');
  }, [theme]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setTheme(savedTheme());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // The switch still works for this tab when browser storage is disabled.
    }
  }

  return { theme, choose };
}

export function ThemeSwitch({ theme, choose }: ReturnType<typeof usePlannerTheme>) {
  return <div className="theme-switch" role="group" aria-label="Motyw ekranu">
    <button type="button" aria-label="Jasny motyw" title="Jasny motyw" aria-pressed={theme === 'light'} onClick={() => choose('light')}>
      <Sun aria-hidden="true" size={18}/>
    </button>
    <button type="button" aria-label="Ciemny motyw" title="Ciemny motyw" aria-pressed={theme === 'dark'} onClick={() => choose('dark')}>
      <Moon aria-hidden="true" size={17}/>
    </button>
  </div>;
}
