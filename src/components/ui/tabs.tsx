import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface TabItem {
  id: string;
  label: ReactNode;
  badge?: ReactNode;
}

/** Segmented control ala iOS. */
export function Tabs({ items, value, onChange, className }: { items: TabItem[]; value: string; onChange: (id: string) => void; className?: string }) {
  return (
    <div className={cn('flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-ios-fill p-1 scrollbar-thin w-fit', className)} role="tablist">
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            'press flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold',
            value === t.id ? 'bg-white text-slate-900 shadow-[0_3px_8px_-2px_rgb(0_0_0/0.15),0_0_0_0.5px_rgb(0_0_0/0.04)]' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {t.label}
          {t.badge}
        </button>
      ))}
    </div>
  );
}
