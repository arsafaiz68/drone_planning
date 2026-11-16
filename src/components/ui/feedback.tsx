/** Toaster & dialog konfirmasi global. */
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { cn } from '@/utils/cn';
import { Button } from './button';
import { Dialog } from './overlay';

export function Toaster() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed top-3 left-1/2 z-[1500] flex w-[calc(100%-1.5rem)] max-w-sm -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const Icon = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle }[t.kind];
        const tone = {
          success: 'text-ios-green',
          error: 'text-ios-red',
          info: 'text-ios-blue',
          warning: 'text-ios-orange',
        }[t.kind];
        return (
          <div key={t.id} className={cn('glass-strong animate-in pointer-events-auto flex items-start gap-3 rounded-[22px] px-4 py-3', tone)}>
            <Icon className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-slate-600">{t.description}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} className="rounded-full p-0.5 text-slate-400 hover:bg-ios-fill hover:text-slate-700" aria-label="Tutup notifikasi">
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmDialog() {
  const state = useUiStore((s) => s.confirmState);
  const close = useUiStore((s) => s.closeConfirm);
  return (
    <Dialog
      open={!!state}
      onClose={() => close(false)}
      title={state?.title ?? ''}
      size="sm"
      elevated
      footer={
        <>
          <Button variant="outline" onClick={() => close(false)}>
            Batal
          </Button>
          <Button variant={state?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>
            {state?.confirmLabel ?? 'Ya, lanjutkan'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-700 whitespace-pre-line">{state?.description}</p>
    </Dialog>
  );
}
