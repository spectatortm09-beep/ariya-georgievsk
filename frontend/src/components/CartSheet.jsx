import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Clock,
  CreditCard,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { resolveMediaUrl } from '../api/client';
import { formatPrice, getShortAddress } from '../utils/format';

function getDefaultPickupTime() {
  const target = new Date(Date.now() + 25 * 60 * 1000);
  let hour = target.getHours();
  let minute = Math.ceil(target.getMinutes() / 5) * 5;
  if (minute >= 60) {
    minute = 0;
    hour = (hour + 1) % 24;
  }
  return {
    hour: String(hour).padStart(2, '0'),
    minute: String(minute).padStart(2, '0'),
  };
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

export function CartSheet({
  isOpen,
  onClose,
  cafe,
  lockedTable,
  cartItems,
  totalPrice,
  onIncrementKey,
  onDecrementKey,
  onClearCart,
  onSubmitOrder,
  submitting,
  submitError,
}) {
  const [guestMode, setGuestMode] = useState('guest_table');
  const [selectedTable, setSelectedTable] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupMode, setPickupMode] = useState('now'); // now | 15m | 30m | custom
  const [pickupTime, setPickupTime] = useState(getDefaultPickupTime);
  const [paymentMethod, setPaymentMethod] = useState('card_waiter');
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState('');

  const tablesCount = cafe?.tables_count || 8;

  useEffect(() => {
    if (selectedTable > tablesCount) {
      setSelectedTable(1);
    }
  }, [tablesCount, selectedTable]);

  useEffect(() => {
    if (isOpen) {
      setLocalError('');
      setPickupTime(getDefaultPickupTime());
    }
  }, [isOpen]);

  const hasStoppedItems = cartItems.some(({ item }) => item.is_stopped);

  const handleSubmit = async () => {
    setLocalError('');
    if (cartItems.length === 0) return;
    if (hasStoppedItems) {
      setLocalError('Уберите из корзины позиции, которые закончились в выбранной точке.');
      return;
    }

    const effectiveType = lockedTable ? 'qr_table' : guestMode;

    if (effectiveType === 'takeaway') {
      if (!customerName.trim()) {
        setLocalError('Укажите ваше имя, чтобы мы подписали заказ на вынос.');
        return;
      }
      if (!customerPhone.trim()) {
        setLocalError('Укажите номер телефона для подтверждения заказа.');
        return;
      }
    }

    let finalComment = comment.trim();
    if (effectiveType === 'takeaway') {
      const formatClock = (msOffset) => {
        const dt = new Date(Date.now() + msOffset);
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        return `${hh}:${mm}`;
      };
      let pickupLabel = 'сейчас';
      if (pickupMode === '15m') pickupLabel = `к ${formatClock(15 * 60 * 1000)}`;
      else if (pickupMode === '30m') pickupLabel = `к ${formatClock(30 * 60 * 1000)}`;
      else if (pickupMode === 'custom') {
        pickupLabel = `к ${pickupTime.hour}:${pickupTime.minute}`;
      }
      const prefix = `Время получения: ${pickupLabel}`;
      finalComment = finalComment ? `${prefix}\n${finalComment}` : prefix;
    }

    const payload = {
      cafe_id: cafe.id,
      order_type: effectiveType,
      table_number:
        effectiveType === 'qr_table'
          ? lockedTable
          : effectiveType === 'guest_table'
            ? Number(selectedTable)
            : null,
      customer_name: effectiveType === 'takeaway' ? customerName.trim() : '',
      customer_phone: effectiveType === 'takeaway' ? customerPhone.trim() : '',
      payment_method: paymentMethod,
      comment: finalComment,
      items: cartItems.map(({ item, quantity, optionIds }) => ({
        menu_item_id: item.id,
        quantity,
        selected_option_ids: optionIds || [],
      })),
    };

    await onSubmitOrder(payload);
  };

  const errorToShow = localError || submitError;

  const footer =
    cartItems.length > 0 ? (
      <div className="space-y-2.5">
        {errorToShow && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorToShow}</span>
          </div>
        )}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || hasStoppedItems}
          className="btn-press-soft flex h-12 w-full items-center justify-center rounded-2xl px-4 text-base font-bold text-white hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent-primary)' }}
        >
          {submitting
            ? 'Отправляем заказ...'
            : `Оформить заказ • ${formatPrice(totalPrice)}`}
        </button>
      </div>
    ) : null;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Ваш заказ"
      footer={footer}
    >
      {cartItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <div
            className="mb-4 flex h-16 w-16 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
          >
            <ShoppingBag className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold" style={{ color: 'var(--text-heading)' }}>
            Корзина пока пуста
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Добавьте любимый кофе или десерт из меню
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-5 h-11 rounded-2xl px-6 text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            Перейти к меню
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Точка и стол / способ получения */}
          <div
            className="rounded-2xl p-3.5"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              {cafe?.name}
            </div>
            <div className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {getShortAddress(cafe?.address)}
            </div>

            {lockedTable ? (
              <div
                className="mt-3 inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-white"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <UtensilsCrossed className="h-4 w-4" />
                <span>Стол №{lockedTable} • зафиксирован по QR</span>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div
                  className="grid grid-cols-2 gap-1.5 rounded-xl p-1"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  <button
                    type="button"
                    onClick={() => setGuestMode('guest_table')}
                    className={`btn-press flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
                      guestMode === 'guest_table' ? 'text-white shadow-sm' : 'hover:bg-black/5'
                    }`}
                    style={
                      guestMode === 'guest_table'
                        ? { backgroundColor: 'var(--accent-primary)' }
                        : { color: 'var(--text-primary)' }
                    }
                  >
                    <UtensilsCrossed className="h-4 w-4" />
                    <span>За столом</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuestMode('takeaway')}
                    className={`btn-press flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
                      guestMode === 'takeaway' ? 'text-white shadow-sm' : 'hover:bg-black/5'
                    }`}
                    style={
                      guestMode === 'takeaway'
                        ? { backgroundColor: 'var(--accent-primary)' }
                        : { color: 'var(--text-primary)' }
                    }
                  >
                    <ShoppingBag className="h-4 w-4" />
                    <span>На вынос</span>
                  </button>
                </div>

                {guestMode === 'guest_table' ? (
                  <div key="guest-table-picker" className="animate-fade-up">
                    <label
                      htmlFor="table-picker"
                      className="mb-1.5 block text-xs font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Выберите номер стола (1–{tablesCount})
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {Array.from({ length: tablesCount }, (_, i) => i + 1).map((num) => {
                        const active = Number(selectedTable) === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setSelectedTable(num)}
                            className="btn-press flex h-11 items-center justify-center rounded-xl text-sm font-bold"
                            style={
                              active
                                ? {
                                    backgroundColor: 'var(--accent-primary)',
                                    color: '#ffffff',
                                  }
                                : {
                                    backgroundColor: 'var(--bg-card)',
                                    color: 'var(--text-primary)',
                                    border: '1px solid var(--border-color)',
                                  }
                            }
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div key="takeaway-fields" className="space-y-2.5 animate-fade-up">
                    <div>
                      <label
                        htmlFor="customer-name"
                        className="mb-1 block text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Ваше имя *
                      </label>
                      <input
                        id="customer-name"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Например, Анна"
                        className="h-11 w-full rounded-xl px-3.5 text-[15px] outline-none transition focus:ring-2"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="customer-phone"
                        className="mb-1 block text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Телефон *
                      </label>
                      <input
                        id="customer-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+7 (999) 000-00-00"
                        className="h-11 w-full rounded-xl px-3.5 text-[15px] outline-none transition focus:ring-2"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                        }}
                      />
                    </div>

                    <div className="pt-1">
                      <div
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>Когда заберёте?</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'now', label: 'Сейчас' },
                          { id: '15m', label: 'Через 15 мин' },
                          { id: '30m', label: 'Через 30 мин' },
                          { id: 'custom', label: 'Ко времени' },
                        ].map((option) => {
                          const active = pickupMode === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => setPickupMode(option.id)}
                              className="btn-press flex h-11 items-center justify-center rounded-xl px-2 text-sm font-semibold"
                              style={
                                active
                                  ? {
                                      backgroundColor: 'var(--accent-primary)',
                                      color: '#ffffff',
                                    }
                                  : {
                                      backgroundColor: 'var(--bg-card)',
                                      color: 'var(--text-primary)',
                                      border: '1px solid var(--border-color)',
                                    }
                              }
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>

                      {pickupMode === 'custom' && (
                        <div
                          className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl p-3 animate-fade-up"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            border: '1px solid var(--border-color)',
                          }}
                        >
                          <div className="flex-1">
                            <label
                              htmlFor="pickup-hour"
                              className="mb-1 block text-center text-[11px] font-semibold uppercase tracking-wider"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Часы
                            </label>
                            <select
                              id="pickup-hour"
                              value={pickupTime.hour}
                              onChange={(e) =>
                                setPickupTime((prev) => ({ ...prev, hour: e.target.value }))
                              }
                              className="h-12 w-full rounded-xl px-2 text-center text-lg font-extrabold outline-none"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-heading)',
                                border: '1px solid var(--border-color)',
                              }}
                            >
                              {HOUR_OPTIONS.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <span
                            className="pt-5 text-2xl font-extrabold"
                            style={{ color: 'var(--accent-primary)' }}
                          >
                            :
                          </span>

                          <div className="flex-1">
                            <label
                              htmlFor="pickup-minute"
                              className="mb-1 block text-center text-[11px] font-semibold uppercase tracking-wider"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Минуты
                            </label>
                            <select
                              id="pickup-minute"
                              value={pickupTime.minute}
                              onChange={(e) =>
                                setPickupTime((prev) => ({ ...prev, minute: e.target.value }))
                              }
                              className="h-12 w-full rounded-xl px-2 text-center text-lg font-extrabold outline-none"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-heading)',
                                border: '1px solid var(--border-color)',
                              }}
                            >
                              {MINUTE_OPTIONS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Состав корзины */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                Позиции в заказе
              </span>
              <button
                type="button"
                onClick={onClearCart}
                className="inline-flex h-11 items-center gap-1 px-2 text-xs font-semibold text-red-600 transition active:opacity-70"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Очистить
              </button>
            </div>

            <div className="space-y-2.5">
              {cartItems.map(({ key, item, quantity, optionsSummary, unitPrice }) => (
                <div
                  key={key}
                  className={`flex items-center gap-3 rounded-2xl p-2.5 ${
                    item.is_stopped ? 'opacity-65 ring-1 ring-red-400' : ''
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <img
                    src={resolveMediaUrl(item.image_url)}
                    alt={item.name}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {item.name}
                    </div>
                    {optionsSummary && (
                      <div className="truncate text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {optionsSummary}
                      </div>
                    )}
                    <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {item.is_stopped ? (
                        <span className="font-semibold text-red-600">Закончилось в этой точке</span>
                      ) : (
                        formatPrice(unitPrice * quantity)
                      )}
                    </div>
                  </div>
                  <div
                    className="flex h-11 shrink-0 items-center rounded-xl"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onDecrementKey(key)}
                      className="btn-press flex h-11 w-10 items-center justify-center rounded-l-xl active:opacity-60"
                      aria-label="Уменьшить"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span
                      key={quantity}
                      className="animate-count-pop min-w-[20px] items-center justify-center text-center text-sm font-bold"
                    >
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncrementKey(key)}
                      disabled={item.is_stopped}
                      className="btn-press flex h-11 w-10 items-center justify-center rounded-r-xl active:opacity-60 disabled:opacity-40"
                      aria-label="Увеличить"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Способ оплаты */}
          <div>
            <div className="mb-2 text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
              Способ оплаты
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('card_waiter')}
                className="btn-press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-3 text-sm font-semibold"
                style={
                  paymentMethod === 'card_waiter'
                    ? {
                        backgroundColor: 'var(--accent-primary)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-color)',
                      }
                }
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span className="leading-tight">Картой при получении</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className="btn-press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-3 text-sm font-semibold"
                style={
                  paymentMethod === 'cash'
                    ? {
                        backgroundColor: 'var(--accent-primary)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-color)',
                      }
                }
              >
                <Banknote className="h-4 w-4 shrink-0" />
                <span>Наличными</span>
              </button>
            </div>
          </div>

          {/* Комментарий */}
          <div>
            <label
              htmlFor="order-comment"
              className="mb-1.5 block text-sm font-bold"
              style={{ color: 'var(--text-heading)' }}
            >
              Комментарий к заказу
            </label>
            <textarea
              id="order-comment"
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                !lockedTable && guestMode === 'takeaway'
                  ? 'Пожелания по заказу, например: без сахара...'
                  : 'Например: без сахара, корицу сверху...'
              }
              className="w-full resize-none rounded-2xl p-3 text-[15px] outline-none transition focus:ring-2"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
              }}
            />
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
