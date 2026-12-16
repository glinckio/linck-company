import { useEffect, useRef, useState } from 'react';
import { useUiStore } from '../../bridge/ui-store.ts';
import { THEME_IDS, THEMES } from '../../theme/themes.ts';

const dockBtn =
  'flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs transition-colors hover:bg-paper-2';

/** Company look picker (scene + panels). Also cycled with the T key. */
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

  const current = THEMES[themeId];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="dock-theme"
        aria-expanded={open}
        title="Visual da empresa (T)"
        className={`${dockBtn} ${open ? 'text-accent' : 'text-ink-soft'}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Swatches colors={current.swatches} />
        <span className="hidden xl:inline">Tema</span>
      </button>
      {open && (
        <div
          data-testid="theme-menu"
          className="glass panel-in absolute top-10 left-0 z-50 w-64 rounded-2xl p-2"
        >
          <p className="px-2 pb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
            Visual da empresa
          </p>
          {THEME_IDS.map((id) => {
            const t = THEMES[id];
            const active = id === themeId;
            return (
              <button
                key={id}
                type="button"
                data-testid={`theme-${id}`}
                aria-pressed={active}
                className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left ${active ? 'bg-accent text-night' : 'hover:bg-paper-2'}`}
                onClick={() => {
                  useUiStore.getState().setTheme(id);
                  setOpen(false);
                }}
              >
                <Swatches colors={t.swatches} />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold">{t.name}</span>
                  <span
                    className={`block truncate text-[10px] ${active ? 'text-night/70' : 'text-ink-soft'}`}
                  >
                    {t.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Swatches({ colors }: { colors: readonly string[] }) {
  return (
    <span className="flex shrink-0 -space-x-1">
      {colors.map((c) => (
        <span
          key={c}
          className="h-3.5 w-3.5 rounded-full border border-line"
          style={{ background: c }}
        />
      ))}
    </span>
  );
}
