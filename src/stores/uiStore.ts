import { create } from 'zustand';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

export type PlanFormMode = 'create' | 'edit' | 'duplicate';
export interface PlanFormState {
  mode: PlanFormMode;
  planId?: string;
  locationId?: string;
  teamTemplateId?: string;
}

export interface ConfirmState {
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
}

interface UiState {
  sidebarOpen: boolean;
  drawerLocationId: string | null;
  planForm: PlanFormState | null;
  movePlanId: string | null;
  coordinateLocationId: string | null;
  pickCoordinateFor: string | null;
  confirmState: ConfirmState | null;
  toasts: Toast[];
  setSidebarOpen: (v: boolean) => void;
  openDrawer: (locationId: string | null) => void;
  openPlanForm: (s: PlanFormState | null) => void;
  openMove: (planId: string | null) => void;
  openCoordinate: (locationId: string | null) => void;
  setPickCoordinateFor: (locationId: string | null) => void;
  confirm: (opts: Omit<ConfirmState, 'resolve'>) => Promise<boolean>;
  closeConfirm: (ok: boolean) => void;
  toast: (kind: ToastKind, title: string, description?: string) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 1;

export const useUiStore = create<UiState>()((set, get) => ({
  sidebarOpen: false,
  drawerLocationId: null,
  planForm: null,
  movePlanId: null,
  coordinateLocationId: null,
  pickCoordinateFor: null,
  confirmState: null,
  toasts: [],
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  openDrawer: (locationId) => set({ drawerLocationId: locationId }),
  openPlanForm: (s) => set({ planForm: s }),
  openMove: (planId) => set({ movePlanId: planId }),
  openCoordinate: (locationId) => set({ coordinateLocationId: locationId }),
  setPickCoordinateFor: (locationId) => set({ pickCoordinateFor: locationId }),
  confirm: (opts) =>
    new Promise<boolean>((resolve) => {
      get().confirmState?.resolve(false);
      set({ confirmState: { ...opts, resolve } });
    }),
  closeConfirm: (ok) => {
    get().confirmState?.resolve(ok);
    set({ confirmState: null });
  },
  toast: (kind, title, description) => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, kind, title, description }].slice(-5) });
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 8000 : 4500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  success: (t: string, d?: string) => useUiStore.getState().toast('success', t, d),
  error: (t: string, d?: string) => useUiStore.getState().toast('error', t, d),
  info: (t: string, d?: string) => useUiStore.getState().toast('info', t, d),
  warning: (t: string, d?: string) => useUiStore.getState().toast('warning', t, d),
};
