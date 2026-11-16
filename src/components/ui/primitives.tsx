/** Komponen dasar bergaya shadcn/ui: Badge, Card, Input, Textarea, Label, Select, Switch, Progress, EmptyState. */
import { forwardRef, type HTMLAttributes, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

export const badgeVariants = cva('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap', {
  variants: {
    variant: {
      default: 'bg-navy-50/80 text-navy-800 border-navy-200/60',
      outline: 'bg-white/60 text-slate-700 border-black/10',
      success: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/60',
      warning: 'bg-amber-50/80 text-amber-800 border-amber-200/60',
      danger: 'bg-red-50/80 text-red-700 border-red-200/60',
      info: 'bg-blue-50/80 text-blue-700 border-blue-200/60',
      muted: 'bg-ios-fill text-slate-600 border-transparent',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('glass rounded-[22px]', className)} {...props} />;
}
export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-2', className)} {...props} />;
}
export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-[15px] font-semibold tracking-[-0.02em] text-slate-900', className)} {...props} />;
}
export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-slate-500', className)} {...props} />;
}
export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 pt-2', className)} {...props} />;
}

const fieldBase =
  'w-full rounded-xl border border-black/[0.06] bg-white/70 px-3.5 text-sm text-slate-900 shadow-[inset_0_1px_2px_rgb(0_0_0/0.04)] backdrop-blur placeholder:text-slate-400 transition-shadow focus:outline-none focus:ring-4 focus:ring-navy-500/20 focus:border-navy-500/60 focus:bg-white disabled:cursor-not-allowed disabled:bg-ios-fill disabled:text-slate-500';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBase, 'h-10', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBase, 'min-h-[72px] py-2', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(fieldBase, 'h-10 pr-8', className)} {...props}>
    {children}
  </select>
));
Select.displayName = 'Select';

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-xs font-medium text-slate-500', className)} {...props} />;
}

export function Field({ label, hint, children, className, required }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <Label>
        {label}
        {required && <span className="text-red-600"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm', disabled && 'cursor-not-allowed opacity-60')} htmlFor={id}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors duration-300', checked ? 'bg-ios-green' : 'bg-[rgb(120_120_128/0.16)]')}
      >
        <span className={cn('absolute top-[2px] left-[2px] h-[22px] w-[22px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_1px_1px_rgb(0_0_0/0.16)] transition-transform duration-300 ease-ios', checked && 'translate-x-5')} />
      </button>
      {label && <span className="text-slate-700">{label}</span>}
    </label>
  );
}

export function Progress({ value, className, tone = 'navy' }: { value: number; className?: string; tone?: 'navy' | 'green' | 'amber' | 'red' }) {
  const color = { navy: 'bg-ios-blue', green: 'bg-ios-green', amber: 'bg-ios-orange', red: 'bg-ios-red' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-ios-fill', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-all duration-500', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 glass rounded-[22px] p-10 text-center">
      {icon && <div className="text-slate-400 [&_svg]:size-8">{icon}</div>}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <div className="max-w-md text-xs text-slate-500">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function InfoRow({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-[140px_1fr] gap-2 py-1.5 text-sm border-b border-ios-separator last:border-0', className)}>
      <dt className="text-slate-500 text-xs pt-0.5">{label}</dt>
      <dd className="text-slate-900 break-words whitespace-pre-line">{value === '' || value === null || value === undefined ? <span className="text-slate-400">-</span> : value}</dd>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.03em] text-navy-900">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children?: ReactNode; className?: string }) {
  const styles = {
    info: 'border-blue-200/60 bg-blue-50/70 text-blue-900',
    warning: 'border-amber-200/60 bg-amber-50/70 text-amber-900',
    danger: 'border-red-200/60 bg-red-50/70 text-red-900',
    success: 'border-emerald-200/60 bg-emerald-50/70 text-emerald-900',
  }[tone];
  return (
    <div className={cn('rounded-2xl border px-4 py-2.5 text-sm backdrop-blur', styles, className)} role={tone === 'danger' ? 'alert' : 'status'}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="text-xs mt-0.5 space-y-1">{children}</div>}
    </div>
  );
}
