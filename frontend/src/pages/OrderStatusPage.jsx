import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { api } from '../api/client';
import { MobileShell } from '../components/MobileShell';
import { PushSubscribeCard } from '../components/PushSubscribeCard';
import { formatPrice, getShortAddress } from '../utils/format';

const STATUS_BADGE = {
  new: { label: 'Заказ отправлен!', bg: 'rgba(236, 166, 68, 0.2)', color: '#9A5B00' },
  in_progress: { label: 'Готовится', bg: 'rgba(30, 99, 58, 0.14)', color: '#1E633A' },
  completed: { label: 'Готов! Приятного аппетита', bg: 'rgba(16, 185, 129, 0.18)', color: '#065F46' },
  canceled: { label: 'Отменён', bg: 'rgba(220, 38, 38, 0.14)', color: '#991B1B' },
};

export function OrderStatusPage() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchStatus = async (isFirst = false) => {
      try {
        const data = await api.getOrder(orderId);
        if (active) {
          setOrder(data);
          setError('');
        }
      } catch (err) {
        if (active && isFirst) {
          setError(err.message || 'Заказ не найден.');
        }
      } finally {
        if (active && isFirst) setLoading(false);
      }
    };

    fetchStatus(true);
    const timer = setInterval(() => {
      fetchStatus(false);
    }, 8000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [orderId]);

  const theme = order?.cafe_theme === 'loft' ? 'loft' : 'classic';
  const statusInfo = STATUS_BADGE[order?.status] || STATUS_BADGE.new;

  return (
    <MobileShell theme={theme}>
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
        {loading ? (
          <div className="text-sm font-semibold opacity-70">Загружаем статус заказа...</div>
        ) : error || !order ? (
          <div className="space-y-4">
            <p className="text-base font-bold text-red-700">{error || 'Заказ не найден.'}</p>
            <Link
              to="/"
              className="btn-press inline-flex h-11 items-center justify-center rounded-2xl px-6 text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              На главную
            </Link>
          </div>
        ) : (
          <>
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg animate-pop-in"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <CheckCircle2 className="h-10 w-10" />
            </div>

            <h1
              className="mt-5 text-2xl font-extrabold animate-fade-up"
              style={{ color: 'var(--text-heading)', '--delay': '60ms' }}
            >
              Заказ #{order.display_number || order.id}
            </h1>
            <p
              className="mt-1.5 text-sm animate-fade-up"
              style={{ color: 'var(--text-secondary)', '--delay': '100ms' }}
            >
              {order.cafe_name} • {getShortAddress(order.cafe_address)}
            </p>

            <div
              className="mt-5 inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold animate-fade-up"
              style={{ backgroundColor: statusInfo.bg, color: statusInfo.color, '--delay': '140ms' }}
            >
              <Clock className="h-4 w-4 shrink-0" />
              <span>{statusInfo.label}</span>
            </div>

            {order.status !== 'completed' && order.status !== 'canceled' && (
              <PushSubscribeCard orderId={order.id} />
            )}

            <div
              className="mt-5 w-full rounded-3xl p-5 text-left shadow-card animate-fade-up"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                '--delay': '190ms',
              }}
            >
              <div
                className="flex items-center justify-between pb-3"
                style={{ borderBottom: '1px solid var(--border-color)' }}
              >
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                  Получение
                </span>
                <span
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold text-white"
                  style={{
                    backgroundColor:
                      order.order_type === 'takeaway'
                        ? 'var(--accent-danger)'
                        : 'var(--accent-primary)',
                  }}
                >
                  {order.order_type === 'takeaway' ? (
                    <>
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>На вынос</span>
                    </>
                  ) : (
                    <>
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      <span>Стол №{order.table_number}</span>
                    </>
                  )}
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {order.items.map((item, idx) => (
                  <div key={`${item.menu_item_id}-${idx}`} className="flex justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div style={{ color: 'var(--text-primary)' }}>
                        {item.name} × {item.quantity}
                      </div>
                      {item.options_summary && (
                        <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {item.options_summary}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 font-semibold">{formatPrice(item.line_total)}</span>
                  </div>
                ))}
              </div>

              <div
                className="mt-4 flex items-center justify-between pt-3 text-base font-extrabold"
                style={{
                  borderTop: '1px solid var(--border-color)',
                  color: 'var(--text-heading)',
                }}
              >
                <span>Итого</span>
                <span>{formatPrice(order.total_price)}</span>
              </div>

              <div className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Оплата: {order.payment_method_display}
              </div>
            </div>

            <div className="safe-pb mt-6 flex w-full flex-col items-center gap-2">
              <Link
                to={`/menu?cafe=${order.cafe_id}`}
                className="btn-press flex h-12 w-full items-center justify-center rounded-2xl text-sm font-bold text-white"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Открыть меню
              </Link>
              <Link
                to="/"
                className="btn-press inline-flex h-11 items-center justify-center rounded-xl px-4 text-xs font-semibold hover:brightness-95"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Смотреть другие заведения
              </Link>
            </div>
          </>
        )}
      </div>
    </MobileShell>
  );
}
