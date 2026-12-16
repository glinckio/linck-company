import { useEffect, useRef, useState } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { THEME_IDS, THEMES, type ThemeId } from '../../theme/themes.ts';
import { IconPalette } from '../shared/icons.tsx';

export const iconBtn =
  'relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-paper-2';

/** Company look picker (scene + panels), as preview cards. Also cycled with the T key. */
export function ThemePicker() {
  const themeId = useUiStore((s) => s.themeId);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="dock-theme"
        data-tip="Tema (T)"
        aria-label="Tema"
        aria-expanded={open}
        className={`tip ${iconBtn} ${open ? 'bg-paper-2 text-accent' : 'text-ink-soft hover:text-ink'}`}
        onClick={() => setOpen((o) => !o)}
      >
        <IconPalette />
      </button>
      {open && (
        <div
          data-testid="theme-menu"
          className="glass panel-in absolute top-11 right-0 z-50 w-[22rem] rounded-2xl p-3"
        >
          <p className="pb-2 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
            Visual da empresa
          </p>
          <div className="grid grid-cols-3 gap-2">
            {THEME_IDS.map((id) => {
              const t = THEMES[id];
              const active = id === themeId;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`theme-${id}`}
                  aria-pressed={active}
                  title={t.description}
                  className={`overflow-hidden rounded-xl border text-left transition ${active ? 'border-accent ring-2 ring-accent/50' : 'border-line hover:border-ink-soft'}`}
                  onClick={() => {
                    useUiStore.getState().setTheme(id);
                    setOpen(false);
                  }}
                >
                  <Preview id={id} />
                  <span className="block truncate px-2 py-1.5 text-[11px] font-semibold">
                    {t.name.replace(' (padrão)', '')}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="pt-2 text-[10px] text-ink-soft">{THEMES[themeId].description}</p>
        </div>
      )}
    </div>
  );
}

/** A tiny office drawn with the theme's own colors. */
function Preview({ id }: { id: ThemeId }) {
  const t = THEMES[id];
  return (
    <span className="relative block h-16" style={{ background: t.background }}>
      <span
        className="absolute inset-x-3 top-3 bottom-2 rounded-md"
        style={{ background: t.rooms.DEVELOPMENT, boxShadow: `0 0 0 2px ${t.palette.wall}` }}
      />
      <span
        className="absolute top-5 left-5 h-2 w-6 rounded-sm"
        style={{ background: t.palette.woodDark }}
      />
      <span
        className="absolute top-9 right-5 h-2 w-6 rounded-sm"
        style={{ background: t.palette.woodDark }}
      />
      <span
        className="absolute right-4 bottom-3.5 h-2.5 w-2.5 rounded-full"
        style={{ background: t.ui.accent, boxShadow: `0 0 8px ${t.ui.accent}` }}
      />
      <span
        className="absolute bottom-3.5 left-5 h-2 w-2 rounded-full"
        style={{ background: t.ui.accent2 }}
      />
    </span>
  );
}
