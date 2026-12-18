import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { inspectPaper } from './plan-paper';

type Mode = 'auto' | 'dark' | 'original';
type PageView = { lightPaper: boolean; mode: Mode };
type PageViews = Partial<Record<string, PageView>>;
const PlanViews = createContext<[PageViews, Dispatch<SetStateAction<PageViews>>] | null>(null);

// The cache and overrides belong to this open project, never to its saved data.
export function PlanAppearanceProvider({ children }: { children: ReactNode }) {
  const views = useState<PageViews>({});
  return <PlanViews.Provider value={views}>{children}</PlanViews.Provider>;
}

export function usePlanAppearance(documentId: string, page: number) {
  const [views, setViews] = useContext(PlanViews)!;
  const key = JSON.stringify([documentId, page]);
  const view = views[key];

  function inspect(canvas: HTMLCanvasElement) {
    if (view) return;
    const lightPaper = inspectPaper(canvas);
    setViews(prev => prev[key] ? prev : { ...prev, [key]: { lightPaper, mode: 'auto' } });
  }

  function choose(mode: Mode) {
    if (view) setViews(prev => ({ ...prev, [key]: { ...view, mode } }));
  }

  const tone = view?.mode === 'auto' ? (view.lightPaper ? 'dark' : 'original') : view?.mode;
  return { inspect, mode: view?.mode, tone, choose };
}

export function PlanToneSelect({ mode, choose, tone }: ReturnType<typeof usePlanAppearance>) {
  return <label className="plan-tone" title="Auto przyciemnia jasne tło rzutu w ciemnym motywie. Wybór dotyczy tej strony PDF.">
    <span>PDF</span>
    <select aria-label="Wygląd strony PDF" value={mode ?? 'auto'} disabled={!mode}
      aria-description={mode === 'auto' ? (tone === 'dark' ? 'Ciemny rzut' : 'Oryginalne kolory') : undefined}
      onChange={event => choose(event.target.value as Mode)}>
      <option value="auto">Auto</option>
      <option value="dark">Ciemny</option>
      <option value="original">Oryginał</option>
    </select>
  </label>;
}
