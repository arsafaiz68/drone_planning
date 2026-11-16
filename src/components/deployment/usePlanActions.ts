import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import type { DeploymentPlan } from '@/types';

export function usePlanActions() {
  const openPlanForm = useUiStore((s) => s.openPlanForm);
  const openMove = useUiStore((s) => s.openMove);
  const confirm = useUiStore((s) => s.confirm);
  const deletePlan = usePlanningStore((s) => s.deletePlan);
  return {
    edit: (p: DeploymentPlan) => openPlanForm({ mode: 'edit', planId: p.id }),
    duplicate: (p: DeploymentPlan) => openPlanForm({ mode: 'duplicate', planId: p.id }),
    move: (p: DeploymentPlan) => openMove(p.id),
    create: (locationId?: string) => openPlanForm({ mode: 'create', locationId }),
    remove: async (p: DeploymentPlan) => {
      const ok = await confirm({
        title: 'Hapus rencana penempatan?',
        description: `"${p.name}" akan dihapus dari Local Storage perangkat ini.\nData Google Spreadsheet tidak terpengaruh.`,
        confirmLabel: 'Hapus',
        destructive: true,
      });
      if (!ok) return;
      deletePlan(p.id);
      toast.success('Rencana dihapus', p.name);
    },
  };
}
