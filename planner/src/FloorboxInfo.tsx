import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const guidance = 'Przy pozycjonowaniu puszki podłogowej weź pod uwagę rozstawienie rurek od ogrzewania oraz stabilną podstawę na której zostanie oparta puszka. Uwzględnij głębokość min 8cm (optymalnie 9-10cm) licząc od docelowej powierzchni podłogi';

export function FloorboxInfo({ standalone = false }: { standalone?: boolean }) {
  const icon = useRef<HTMLElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, show] = useState(false);

  // The draggable tiles and pins are already buttons. Keep their existing tab stop.
  useLayoutEffect(() => {
    const target = icon.current?.closest('button') ?? icon.current;
    if (!target) return;
    const focus = () => { if (target.matches(':focus-visible')) show(true); };
    const close = () => show(false);
    target.addEventListener('focus', focus);
    target.addEventListener('blur', close);
    return () => {
      target.removeEventListener('focus', focus);
      target.removeEventListener('blur', close);
    };
  }, []);

  useLayoutEffect(() => {
    const anchor = icon.current, el = tip.current;
    if (!open || !anchor || !el) return;
    const target = anchor.closest('button, .circuit-pin') ?? anchor;
    const rect = anchor.getBoundingClientRect();
    const bounds = target.getBoundingClientRect();
    const { width, height } = el.getBoundingClientRect();
    const above = Math.min(rect.top, bounds.top) - height - 8;
    const below = Math.max(rect.bottom, bounds.bottom) + 8;
    const top = above >= 8 ? above : Math.min(below, innerHeight - height - 8);
    const left = rect.left + (rect.width - width) / 2;
    el.style.top = Math.max(8, top) + 'px';
    el.style.left = Math.max(8, Math.min(innerWidth - width - 8, left)) + 'px';

    // Preserve the keyboard instructions supplied by dnd-kit.
    const previous = target.getAttribute('aria-describedby');
    target.setAttribute('aria-describedby', previous ? previous + ' ' + id : id);

    const close = () => show(false);
    const outside = (e: PointerEvent) => { if (e.target !== anchor) close(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      if (previous === null) target.removeAttribute('aria-describedby');
      else target.setAttribute('aria-describedby', previous);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, id]);

  const app = icon.current?.closest('.app');
  return <>
    <i ref={icon} className="floorbox-info" title="" role="img" aria-label="Wskazówka montażowa"
      tabIndex={standalone ? 0 : undefined}
      onPointerEnter={e => { if (!e.buttons && e.pointerType !== 'touch') show(true); }}
      onPointerLeave={e => { if (e.pointerType !== 'touch') show(false); }}
      onPointerDown={e => { e.stopPropagation(); e.preventDefault(); }}
      onClick={e => { e.stopPropagation(); e.preventDefault(); show(true); }}>i</i>
    {open && app && createPortal(<div ref={tip} role="tooltip" id={id} className="floorbox-tip">{guidance}</div>, app)}
  </>;
}
