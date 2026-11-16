/** Searchable dropdown (combobox) ringan dengan navigasi keyboard. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ComboOption {
  value: string;
  label: string;
  description?: string;
  group?: string;
  disabled?: boolean;
  badge?: ReactNode;
}

export interface ComboboxProps {
  options: ComboOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'Pilih…',
  searchPlaceholder = 'Cari…',
  emptyText = 'Tidak ada pilihan.',
  disabled,
  clearable = true,
  className,
  id,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = options.find((o) => o.value === value) ?? null;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return options;
    return options.filter((o) => `${o.label} ${o.description ?? ''} ${o.group ?? ''}`.toLowerCase().includes(s));
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    setTimeout(() => inputRef.current?.focus(), 0);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => setActive(0), [q, open]);

  const pick = (o: ComboOption) => {
    if (o.disabled) return;
    onChange(o.value);
    setOpen(false);
    setQ('');
  };

  let lastGroup: string | undefined;
  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white/70 px-3.5 text-left text-sm shadow-[inset_0_1px_2px_rgb(0_0_0/0.04)] backdrop-blur focus:outline-none focus:ring-4 focus:ring-navy-500/20 disabled:cursor-not-allowed disabled:bg-ios-fill',
          !selected && 'text-slate-400',
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <span className="flex items-center gap-1 text-slate-400">
          {clearable && selected && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              className="rounded-full p-0.5 hover:bg-ios-fill hover:text-slate-700"
              aria-label="Kosongkan"
            >
              <X className="size-3.5" />
            </span>
          )}
          <ChevronsUpDown className="size-4" />
        </span>
      </button>
      {open && (
        <div className="glass-strong animate-in absolute z-[1400] mt-1.5 w-full min-w-[260px] overflow-hidden rounded-2xl">
          <div className="m-1.5 flex items-center gap-2 rounded-xl bg-ios-fill px-2.5">
            <Search className="size-4 text-slate-400" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(filtered.length - 1, a + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filtered[active]) pick(filtered[active]);
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpen(false);
                }
              }}
              placeholder={searchPlaceholder}
              className="h-9 w-full bg-transparent text-sm outline-none"
            />
          </div>
          <ul className="max-h-64 overflow-y-auto pb-1.5" role="listbox">
            {filtered.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">{emptyText}</li>}
            {filtered.map((o, i) => {
              const showGroup = o.group && o.group !== lastGroup;
              lastGroup = o.group;
              return (
                <li key={o.value}>
                  {showGroup && <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{o.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={o.value === value}
                    disabled={o.disabled}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={cn(
                      'mx-1.5 flex w-[calc(100%-0.75rem)] items-start gap-2 rounded-xl px-2.5 py-2 text-left text-sm',
                      i === active && 'bg-navy-500/10',
                      o.disabled && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <Check className={cn('mt-0.5 size-4 shrink-0 text-navy-700', o.value === value ? 'opacity-100' : 'opacity-0')} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate">{o.label}</span>
                        {o.badge}
                      </span>
                      {o.description && <span className="block truncate text-[11px] text-slate-500">{o.description}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
