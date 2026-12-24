import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { resolveMediaUrl } from '../api/client';
import { formatPrice } from '../utils/format';

function buildInitialSelection(item) {
  const selection = {};
  (item?.option_groups || []).forEach((group) => {
    const defaults = (group.options || []).filter((opt) => opt.is_default).map((opt) => opt.id);
    if (group.selection_type === 'single') {
      if (defaults.length > 0) {
        selection[group.id] = [defaults[0]];
      } else if (group.is_required && group.options?.length > 0) {
        selection[group.id] = [group.options[0].id];
      } else {
        selection[group.id] = [];
      }
    } else {
      selection[group.id] = defaults;
    }
  });
  return selection;
}

export function ItemDetailSheet({ item, quantity, onClose, onAdd, onDecrement, onAddConfigured }) {
  const [selection, setSelection] = useState({});

  useEffect(() => {
    if (item) {
      setSelection(buildInitialSelection(item));
    }
  }, [item]);

  const optionGroups = item?.option_groups || [];
  const hasOptions = optionGroups.length > 0;

  const selectedOptions = useMemo(() => {
    const list = [];
    optionGroups.forEach((group) => {
      const ids = selection[group.id] || [];
      (group.options || []).forEach((opt) => {
        if (ids.includes(opt.id)) {
          list.push({ ...opt, group_name: group.name });
        }
      });
    });
    return list;
  }, [optionGroups, selection]);

  const extraPrice = useMemo(
    () => selectedOptions.reduce((sum, opt) => sum + Number(opt.price_delta || 0), 0),
    [selectedOptions],
  );

  const unitPrice = Number(item?.price || 0) + extraPrice;

  if (!item) return null;
  const stopped = Boolean(item.is_stopped);

  const handleToggleOption = (group, optId) => {
    setSelection((prev) => {
      const current = prev[group.id] || [];
      if (group.selection_type === 'single') {
        if (current.includes(optId) && !group.is_required) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [optId] };
      }
      if (current.includes(optId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optId) };
      }
      return { ...prev, [group.id]: [...current, optId] };
    });
  };

  const handleAddWithOptions = () => {
    onAddConfigured?.(item, selectedOptions);
    onClose?.();
  };

  const footer = stopped ? (
    <div
      className="flex h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold"
      style={{
        backgroundColor: 'var(--bg-subtle)',
        color: 'var(--text-secondary)',
      }}
    >
      Позиция закончилась в этой точке
    </div>
  ) : hasOptions ? (
    <button
      type="button"
      onClick={handleAddWithOptions}
      className="btn-press-soft flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-white hover:brightness-105"
      style={{ backgroundColor: 'var(--accent-primary)' }}
    >
      <Plus className="h-5 w-5" />
      <span>Добавить за {formatPrice(unitPrice)}</span>
    </button>
  ) : quantity > 0 ? (
    <div className="flex items-center gap-3">
      <div
        className="flex h-12 flex-1 items-center justify-between rounded-2xl px-2 text-white"
        style={{ backgroundColor: 'var(--accent-primary)' }}
      >
        <button
          type="button"
          onClick={() => onDecrement(item)}
          className="btn-press flex h-11 w-11 items-center justify-center rounded-xl active:bg-white/20"
          aria-label="Убрать одну штуку"
        >
          <Minus className="h-5 w-5" />
        </button>
        <span key={quantity} className="animate-count-pop text-base font-bold">
          {quantity} • {formatPrice(item.price * quantity)}
        </span>
        <button
          type="button"
          onClick={() => onAdd(item)}
          className="btn-press flex h-11 w-11 items-center justify-center rounded-xl active:bg-white/20"
          aria-label="Добавить ещё"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="btn-press h-12 rounded-2xl px-4 text-sm font-semibold"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        Готово
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={() => onAdd(item)}
      className="btn-press-soft flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold text-white hover:brightness-105"
      style={{ backgroundColor: 'var(--accent-primary)' }}
    >
      <Plus className="h-5 w-5" />
      <span>Добавить за {formatPrice(item.price)}</span>
    </button>
  );

  return (
    <BottomSheet
      isOpen={Boolean(item)}
      onClose={onClose}
      title={item.category_name || 'О блюде'}
      footer={footer}
    >
      <div className="space-y-4">
        <div
          className="relative aspect-square w-full overflow-hidden rounded-2xl"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {item.image_url && (
            <img
              src={resolveMediaUrl(item.image_url)}
              alt={item.name}
              className={`h-full w-full object-cover ${stopped ? 'grayscale-[45%] opacity-75' : ''}`}
            />
          )}
          {stopped && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/35">
              <span className="rounded-full bg-black/80 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-white">
                Закончилось
              </span>
            </div>
          )}
        </div>

        <div>
          <div className="flex items-start justify-between gap-3">
            <h3
              className="text-2xl font-bold leading-tight"
              style={{ color: 'var(--text-heading)' }}
            >
              {item.name}
            </h3>
            <span
              className="shrink-0 rounded-xl px-3 py-1 text-sm font-semibold"
              style={{
                backgroundColor: 'var(--badge-bg)',
                color: 'var(--badge-text)',
              }}
            >
              {item.weight_or_volume}
            </span>
          </div>
          <div
            className="mt-2 text-2xl font-extrabold"
            style={{ color: 'var(--accent-primary)' }}
          >
            {formatPrice(hasOptions ? unitPrice : item.price)}
          </div>
        </div>

        {/* Группы опций: объём, сироп, молоко и т.д. */}
        {hasOptions && !stopped && (
          <div className="space-y-4">
            {optionGroups.map((group) => {
              const pickedIds = selection[group.id] || [];
              return (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-sm font-bold"
                      style={{ color: 'var(--text-heading)' }}
                    >
                      {group.name}
                    </span>
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {group.is_required ? 'Обязательно' : 'По желанию'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(group.options || []).map((opt) => {
                      const active = pickedIds.includes(opt.id);
                      const delta = Number(opt.price_delta || 0);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleToggleOption(group, opt.id)}
                          className="btn-press flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--accent-primary)',
                                  color: '#ffffff',
                                  border: '1px solid transparent',
                                }
                              : {
                                  backgroundColor: 'var(--bg-subtle)',
                                  color: 'var(--text-primary)',
                                  border: '1px solid var(--border-color)',
                                }
                          }
                        >
                          {active && <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.8]" />}
                          <span>{opt.name}</span>
                          {delta > 0 && (
                            <span
                              className={`text-xs font-bold ${
                                active ? 'text-white/90' : 'opacity-70'
                              }`}
                            >
                              +{formatPrice(delta)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {item.description && (
          <div
            className="rounded-2xl p-4 text-[15px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <div
              className="mb-1 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Состав и описание
            </div>
            <p>{item.description}</p>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
