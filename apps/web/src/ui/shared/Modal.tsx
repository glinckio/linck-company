import { type ReactNode, useEffect, useRef } from 'react';

/** Centered dialog over the office. Esc or a click on the backdrop closes it. */
export function Modal({
  title,
  onClose,
  children,
  testId,
  width = 'w-[30rem]',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  width?: string;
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
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-night/60 p-4 backdrop-blur-sm"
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
        className={`glass panel-in max-h-full ${width} max-w-full overflow-y-auto rounded-2xl p-4`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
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
        {children}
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
