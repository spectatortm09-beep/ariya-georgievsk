import { useEffect } from 'react';
import { X } from 'lucide-react';

export function BottomSheet({ isOpen, onClose, title, children, footer }) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-center">
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative z-10 mt-auto flex max-h-[90dvh] w-full max-w-[480px] flex-col rounded-t-[28px] shadow-sheet animate-sheet-up"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-primary)',
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex flex-col items-center pt-2.5 pb-1">
          <span
            className="h-1.5 w-11 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-secondary)' }}
          />
        </div>

        {(title || onClose) && (
          <div
            className="flex items-center justify-between px-5 pb-3 pt-1"
            style={{ borderBottom: '1px solid var(--border-color)' }}
          >
            <h2
              className="text-lg font-bold tracking-tight"
              style={{ color: 'var(--text-heading)' }}
            >
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="flex h-11 w-11 items-center justify-center rounded-full transition active:scale-95"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div
            className="safe-pb px-5 pt-3"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderTop: '1px solid var(--border-color)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
