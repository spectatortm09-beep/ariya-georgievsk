import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, X, XCircle } from 'lucide-react';
import { api } from '../api/client';

export const ACTIVE_ORDERS_STORAGE_KEY = 'ariya_active_orders';
const LEGACY_STORAGE_KEY = 'ariya_active_order';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

function readStoredOrders() {
  try {
    const raw = localStorage.getItem(ACTIVE_ORDERS_STORAGE_KEY);
    let list = [];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } else {
      // Подхватываем старый одиночный ключ, если остался
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (legacy?.id) list = [legacy];
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    }

    const fresh = list.filter(
      (item) => item?.id && (!item.savedAt || Date.now() - item.savedAt <= MAX_AGE_MS),
    );
    if (fresh.length !== list.length) {
      localStorage.setItem(ACTIVE_ORDERS_STORAGE_KEY, JSON.stringify(fresh));
    }
    return fresh;
  } catch {
    return [];
  }
}

function writeStoredOrders(list) {
  try {
    localStorage.setItem(ACTIVE_ORDERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function saveActiveOrder(order) {
  if (!order?.id) return;
  const list = readStoredOrders();
  const entry = {
    id: order.id,
    cafeId: order.cafe_id,
    displayNumber: order.display_number || String(order.id),
    status: order.status || 'new',
    savedAt: Date.now(),
  };
  const idx = list.findIndex((item) => item.id === order.id);
  if (idx >= 0) {
    entry.savedAt = list[idx].savedAt || entry.savedAt;
    list[idx] = entry;
  } else {
    list.unshift(entry);
  }
  writeStoredOrders(list.slice(0, 10));
}

export function removeActiveOrder(orderId) {
  const next = readStoredOrders().filter((item) => item.id !== orderId);
  writeStoredOrders(next);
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
  const [orders, setOrders] = useState(readStoredOrders);

  useEffect(() => {
    const syncFromStorage = () => setOrders(readStoredOrders());
    window.addEventListener('storage', syncFromStorage);
    window.addEventListener('ariya-active-order-changed', syncFromStorage);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener('ariya-active-order-changed', syncFromStorage);
    };
  }, []);

  // Один интервал на все активные заказы
  const hasPending = orders.some(
    (o) => o.status !== 'completed' && o.status !== 'canceled',
  );

  useEffect(() => {
    if (!hasPending) return undefined;

    let active = true;
    const pollAll = async () => {
      const current = readStoredOrders();
      const pending = current.filter(
        (o) => o.status !== 'completed' && o.status !== 'canceled',
      );
      if (pending.length === 0) return;

      const updatedById = {};
      const missingIds = new Set();

      await Promise.all(
        pending.map(async (item) => {
          try {
            const fresh = await api.getOrder(item.id);
            updatedById[item.id] = {
              id: fresh.id,
              cafeId: fresh.cafe_id,
              displayNumber: fresh.display_number || String(fresh.id),
              status: fresh.status,
              savedAt: item.savedAt || Date.now(),
            };
          } catch (err) {
            if (err.status === 404) {
              missingIds.add(item.id);
            }
          }
        }),
      );

      if (!active) return;
      const next = current
        .filter((item) => !missingIds.has(item.id))
        .map((item) => updatedById[item.id] || item);
      writeStoredOrders(next);
      setOrders(next);
    };

    pollAll();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollAll();
      }
    }, 6000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pollAll();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasPending, orders.length]);

  const visibleOrders = cafeId
    ? orders.filter((o) => Number(o.cafeId) === Number(cafeId))
    : orders;

  if (visibleOrders.length === 0) return null;

  const handleDismiss = (e, orderId) => {
    e.stopPropagation();
    removeActiveOrder(orderId);
    setOrders((prev) => prev.filter((item) => item.id !== orderId));
  };

  const handleClick = async (orderId) => {
    if (!onOpenOrder) return;
    try {
      const fresh = await api.getOrder(orderId);
      onOpenOrder(fresh);
    } catch {
      removeActiveOrder(orderId);
      setOrders((prev) => prev.filter((item) => item.id !== orderId));
    }
  };

  return (
    <div
      className={`pointer-events-none fixed left-0 right-0 z-40 flex flex-col items-center gap-1.5 px-4 ${
        liftAboveCart
          ? 'bottom-[calc(max(0.875rem,env(safe-area-inset-bottom))+64px)]'
          : 'safe-bottom-offset'
      }`}
    >
      {visibleOrders.slice(0, 3).map((order) => {
        const meta = STATUS_STYLE[order.status] || STATUS_STYLE.new;
        const Icon = meta.icon;
        return (
          <div
            key={order.id}
            role={onOpenOrder ? 'button' : undefined}
            tabIndex={onOpenOrder ? 0 : undefined}
            onClick={onOpenOrder ? () => handleClick(order.id) : undefined}
            className={`pointer-events-auto flex h-11 w-full max-w-[448px] items-center justify-between gap-2 rounded-2xl px-3.5 text-white shadow-float animate-cart-in transition ${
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
              onClick={(e) => handleDismiss(e, order.id)}
              aria-label={`Скрыть статус заказа #${order.displayNumber}`}
              className="btn-press flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white hover:bg-white/30"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
