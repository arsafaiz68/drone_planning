/** Dialog (modal) & Sheet (drawer) dengan portal, tombol Escape, dan kunci scroll. */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

function useOverlayBehaviour(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** z-index lebih tinggi untuk dialog bertumpuk (mis. konfirmasi di atas form). */
  elevated?: boolean;
}

export function Dialog({ open, onClose, title, description, children, footer, size = 'md', elevated }: DialogProps) {
  useOverlayBehaviour(open, onClose);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className={cn('fixed inset-0 flex items-end justify-center p-2 sm:items-center sm:p-4', elevated ? 'z-[1300]' : 'z-[1200]')} role="dialog" aria-modal="true">
      <div className="animate-fade absolute inset-0 bg-black/25 backdrop-blur-[6px]" onClick={onClose} />
      <div className={cn('glass-strong relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-[30px] animate-in', width)}>
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
          <div>
            <h2 className="text-[19px] font-bold tracking-[-0.02em] text-navy-900">{title}</h2>
            {description && <div className="mt-0.5 text-xs text-slate-500">{description}</div>}
          </div>
          <button onClick={onClose} className="press grid size-8 shrink-0 place-items-center rounded-full bg-ios-fill text-slate-500 hover:bg-[rgb(120_120_128/0.2)]" aria-label="Tutup">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-3">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-6 pt-3 pb-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'right' | 'left';
  width?: string;
  /** Tanpa overlay gelap (drawer peta tetap memperlihatkan peta). */
  modal?: boolean;
}

export function Sheet({ open, onClose, title, subtitle, children, footer, side = 'right', width = 'sm:w-[440px]', modal = true }: SheetProps) {
  useOverlayBehaviour(open && modal, onClose);
  if (!open) return null;
  return createPortal(
    <div className={cn('fixed inset-0 z-[1100]', !modal && 'pointer-events-none')}>
      {modal && <div className="animate-fade absolute inset-0 bg-black/20 backdrop-blur-[4px]" onClick={onClose} />}
      <aside
        className={cn(
          'glass-strong pointer-events-auto absolute top-2 bottom-2 flex w-[calc(100%-1rem)] flex-col overflow-hidden rounded-[30px]',
          side === 'right' ? 'right-2 animate-sheet-right' : 'left-2 animate-sheet-left',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ios-separator px-5 pt-4 pb-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold leading-snug tracking-[-0.02em] text-slate-900">{title}</h2>
            {subtitle && <div className="mt-0.5 text-xs text-slate-500">{subtitle}</div>}
          </div>
          <button onClick={onClose} className="press grid size-8 shrink-0 place-items-center rounded-full bg-ios-fill text-slate-500 hover:bg-[rgb(120_120_128/0.2)]" aria-label="Tutup">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex flex-wrap gap-2 border-t border-ios-separator bg-white/30 p-3">{footer}</div>}
      </aside>
    </div>,
    document.body,
  );
}
