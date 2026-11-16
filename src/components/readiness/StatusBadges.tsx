import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { MARKER_COLORS, STATUS_BADGE } from '@/constants';
import { CATEGORY_STYLE } from '@/services/readinessService';
import { READINESS_LABEL, STREAM_LABEL } from '@/services/normalizationService';
import type { MarkerStatus, PlanStatus, ReadinessCategory, ReadinessResult, SourceReadiness, StreamTestStatus } from '@/types';
import { cn } from '@/utils/cn';

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  return <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium', STATUS_BADGE[status])}>{status}</span>;
}

export function SourceReadinessBadge({ value, raw }: { value: SourceReadiness; raw?: string }) {
  const variant = value === 'READY' ? 'success' : value === 'READY_WITH_NOTES' ? 'warning' : value === 'NOT_READY' ? 'danger' : 'muted';
  return (
    <Badge variant={variant} title={raw ? `Nilai asli spreadsheet: ${raw}` : undefined}>
      {READINESS_LABEL[value]}
    </Badge>
  );
}

export function StreamBadge({ value }: { value: StreamTestStatus }) {
  const variant = value === 'SUCCESS' ? 'success' : value === 'ISSUE' || value === 'NOT_TESTED' ? 'warning' : value === 'CANNOT' ? 'danger' : 'muted';
  return <Badge variant={variant}>{STREAM_LABEL[value]}</Badge>;
}

export function CategoryBadge({ category, prefix }: { category: ReadinessCategory; prefix?: string }) {
  const Icon = category === 'Ready' ? CheckCircle2 : category === 'Partially Ready' ? AlertTriangle : XCircle;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', CATEGORY_STYLE[category])}>
      <Icon className="size-3" />
      {prefix ? `${prefix}: ` : ''}
      {category}
    </span>
  );
}

export function MarkerDot({ status, className }: { status: MarkerStatus; className?: string }) {
  return <span className={cn('inline-block size-3 shrink-0 rounded-full ring-2 ring-white shadow', className)} style={{ background: MARKER_COLORS[status] }} />;
}

export function ReadinessList({ result, onlyActions }: { result: ReadinessResult; onlyActions?: boolean }) {
  const items = onlyActions ? result.actionItems : result.items;
  if (!items.length) return <p className="text-xs text-emerald-700">Tidak ada komponen yang perlu ditindaklanjuti.</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((i, k) => {
        const Icon = i.severity === 'ok' ? CheckCircle2 : i.severity === 'warn' ? AlertTriangle : XCircle;
        const color = i.severity === 'ok' ? 'text-emerald-600' : i.severity === 'warn' ? 'text-amber-600' : 'text-red-600';
        return (
          <li key={k} className="flex gap-2 text-xs">
            <Icon className={cn('mt-0.5 size-3.5 shrink-0', color)} />
            <span>
              <span className="font-semibold text-slate-800">{i.component}:</span> <span className="text-slate-600">{i.reason}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
