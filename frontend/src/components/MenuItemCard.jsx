import { Minus, Plus } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { formatPrice } from '../utils/format';

export function MenuItemCard({ item, quantity, index = 0, onOpen, onAdd, onDecrement }) {
  const stopped = Boolean(item.is_stopped);
  const hasOptions = (item.option_groups?.length || 0) > 0;

  return (
    <article
      className={`btn-press-soft flex flex-col overflow-hidden rounded-2xl shadow-card animate-fade-up ${
        stopped ? 'opacity-60' : 'hover:shadow-md'
      }`}
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        '--delay': `${Math.min(index, 6) * 45}ms`,
      }}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="relative block aspect-square w-full overflow-hidden text-left"
        style={{ backgroundColor: 'var(--bg-subtle)' }}
      >
        {item.image_url ? (
          <img
            src={resolveMediaUrl(item.image_url)}
            alt={item.name}
            loading="lazy"
            className={`h-full w-full object-cover transition-transform duration-300 ${
              stopped ? 'grayscale-[45%]' : 'hover:scale-105'
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs font-medium opacity-70">
            {item.name}
          </div>
        )}

        {stopped && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-2">
            <span className="rounded-full bg-black/80 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-white">
              Закончилось
            </span>
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-3">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="flex flex-1 flex-col text-left"
        >
          <span
            className="text-lg font-extrabold leading-tight tracking-tight"
            style={{ color: 'var(--text-heading)' }}
          >
            {formatPrice(item.price)}
          </span>
          <h3
            className="mt-1 line-clamp-2 text-[14px] font-semibold leading-snug"
            style={{ color: 'var(--text-primary)' }}
          >
            {item.name}
          </h3>
          <span
            className="mt-1 text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            {item.weight_or_volume}
          </span>
        </button>

        <div className="mt-3">
          {stopped ? (
            <div
              className="flex h-11 w-full items-center justify-center rounded-xl text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Нет в наличии
            </div>
          ) : hasOptions ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(item);
              }}
              aria-label={`Выбрать опции для ${item.name}`}
              className="btn-press flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-semibold hover:brightness-95"
              style={
                quantity > 0
                  ? {
                      backgroundColor: 'var(--accent-primary)',
                      color: '#ffffff',
                    }
                  : {
                      backgroundColor: 'var(--badge-bg)',
                      color: 'var(--badge-text)',
                      border: '1px solid var(--border-color)',
                    }
              }
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>{quantity > 0 ? `Ещё (${quantity})` : 'Выбрать'}</span>
            </button>
          ) : quantity > 0 ? (
            <div
              className="flex h-11 w-full items-center justify-between rounded-xl px-1 text-white animate-pop-in"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDecrement(item);
                }}
                aria-label="Уменьшить количество"
                className="btn-press flex h-11 w-11 items-center justify-center rounded-xl active:bg-white/20"
              >
                <Minus className="h-4 w-4 stroke-[2.5]" />
              </button>
              <span
                key={quantity}
                className="animate-count-pop min-w-[24px] items-center justify-center text-center text-sm font-bold"
              >
                {quantity}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd(item);
                }}
                aria-label="Увеличить количество"
                className="btn-press flex h-11 w-11 items-center justify-center rounded-xl active:bg-white/20"
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdd(item);
              }}
              aria-label={`Добавить ${item.name}`}
              className="btn-press flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-semibold hover:brightness-95"
              style={{
                backgroundColor: 'var(--badge-bg)',
                color: 'var(--badge-text)',
                border: '1px solid var(--border-color)',
              }}
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Добавить</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
