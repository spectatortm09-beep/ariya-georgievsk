import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, X, XCircle } from 'lucide-react';
import { api } from '../api/client';

export const ACTIVE_ORDER_STORAGE_KEY = 'ariya_active_order';

export function saveActiveOrder(order) {
  if (!order?.id) return;
  try {
    localStorage.setItem(
      ACTIVE_ORDER_STORAGE_KEY,
      JSON.stringify({
        id: order.id,
        cafeId: order.cafe_id,
        displayNumber: order.display_number || String(order.id),
        status: order.status || 'new',
        savedAt: Date.now(),
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function clearActiveOrder() {
  try {
    localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function readStoredOrder() {
  try {
    const raw = localStorage.getItem(ACTIVE_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.id) return null;
    // Автоматически забываем заказ старше 6 часов
    if (parsed.savedAt && Date.now() - parsed.savedAt > 6 * 60 * 60 * 1000) {
      localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const STATUS_STYLE = {
  new: {
    label: 'Отправлен',
    bg: '#F59E0B',
    icon: Clock,
  },
  in_progress: {
    label: 'Готовится',
    bg: '#1E633A',
    icon: Clock,
  },
  completed: {
    label: 'Готов! Можно забирать',
    bg: '#059669',
    icon: CheckCircle2,
  },
  canceled: {
    label: 'Отменён',
    bg: '#DC2626',
    icon: XCircle,
  },
};

export function ActiveOrderBar({ cafeId = null, liftAboveCart = false, onOpenOrder }) {
  const [order, setOrder] = useState(readStoredOrder);

  useEffect(() => {
    const syncFromStorage = () => setOrder(readStoredOrder());
    window.addEventListener('storage', syncFromStorage);
    window.addEventListener('ariya-active-order-changed', syncFromStorage);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener('ariya-active-order-changed', syncFromStorage);
    };
  }, []);

  useEffect(() => {
    if (!order?.id) return undefined;
    if (order.status === 'completed' || order.status === 'canceled') return undefined;

    let active = true;
    const poll = async () => {
      try {
        const fresh = await api.getOrder(order.id);
        if (!active) return;
        const next = {
          id: fresh.id,
          cafeId: fresh.cafe_id,
          displayNumber: fresh.display_number || String(fresh.id),
          status: fresh.status,
          savedAt: order.savedAt || Date.now(),
        };
        setOrder(next);
        try {
          localStorage.setItem(ACTIVE_ORDER_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      } catch (err) {
        if (err.status === 404 && active) {
          clearActiveOrder();
          setOrder(null);
        }
      }
    };

    poll();
    const timer = setInterval(poll, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [order?.id, order?.status, order?.savedAt]);

  if (!order) return null;
  if (cafeId && Number(order.cafeId) !== Number(cafeId)) return null;

  const meta = STATUS_STYLE[order.status] || STATUS_STYLE.new;
  const Icon = meta.icon;

  const handleDismiss = (e) => {
    e.stopPropagation();
    clearActiveOrder();
    setOrder(null);
  };

  const handleClick = async () => {
    if (!onOpenOrder) return;
    try {
      const fresh = await api.getOrder(order.id);
      onOpenOrder(fresh);
    } catch {
      clearActiveOrder();
      setOrder(null);
    }
  };

  return (
    <div
      className={`pointer-events-none fixed left-0 right-0 z-40 flex justify-center px-4 animate-cart-in ${
        liftAboveCart ? 'bottom-[calc(max(0.875rem,env(safe-area-inset-bottom))+64px)]' : 'safe-bottom-offset'
      }`}
    >
      <div
        role={onOpenOrder ? 'button' : undefined}
        tabIndex={onOpenOrder ? 0 : undefined}
        onClick={onOpenOrder ? handleClick : undefined}
        className={`pointer-events-auto flex h-12 w-full max-w-[448px] items-center justify-between gap-2 rounded-2xl px-3.5 text-white shadow-float transition ${
          onOpenOrder ? 'cursor-pointer active:scale-[0.98]' : ''
        }`}
        style={{ backgroundColor: meta.bg }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate text-sm font-extrabold">
            Заказ #{order.displayNumber}
          </span>
          <span className="truncate text-xs font-semibold text-white/90">
            • {meta.label}
          </span>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Скрыть статус заказа"
          className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white hover:bg-white/30"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
