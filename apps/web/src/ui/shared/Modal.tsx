import { type ReactNode, useEffect, useRef } from 'react';

/** Centered dialog over the office. Esc or a click on the backdrop closes it. */
export function Modal({
  title,
  onClose,
  children,
  testId,
  width = 'w-[30rem]',
  fill = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  width?: string;
  /** Full width (no side margin), the window's height minus a top/bottom margin; the body
   *  lays out its own scrolling areas. */
  fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    // Focus the first field for keyboard users.
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop click is a mouse shortcut; Esc and the ✕ button close it too.
    <div
      className={`pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-night/60 backdrop-blur-sm ${fill ? 'py-4' : 'p-4'}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className={
          fill
            ? 'glass panel-in flex h-full w-full flex-col overflow-hidden px-6 py-4'
            : `glass panel-in max-h-full ${width} max-w-full overflow-y-auto rounded-2xl p-4`
        }
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-wide">{title}</h2>
          <button
            type="button"
            aria-label="Fechar"
            className="rounded-full px-2 text-ink-soft hover:bg-paper-2 hover:text-ink"
            onClick={onClose}
          >
            ✕
          </button>
        </div>
        {fill ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
      </div>
    </div>
  );
}

/** Labelled form row. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children.
    <label className="block text-[11px] text-ink-soft">
      <span className="mb-0.5 block">{label}</span>
      {children}
    </label>
  );
}
