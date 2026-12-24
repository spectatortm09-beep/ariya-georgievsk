import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../api/client';
import { ActiveOrderBar, saveActiveOrder } from '../components/ActiveOrderBar';
import { CartSheet } from '../components/CartSheet';
import { ItemDetailSheet } from '../components/ItemDetailSheet';
import { MenuItemCard } from '../components/MenuItemCard';
import { MenuQuickActions } from '../components/MenuQuickActions';
import { MobileShell } from '../components/MobileShell';
import { formatPrice, getShortAddress, pluralizeItems } from '../utils/format';

const STATUS_BADGE = {
  new: { label: 'Заказ отправлен!', bg: 'rgba(236, 166, 68, 0.2)', color: '#9A5B00' },
  in_progress: { label: 'Готовится', bg: 'rgba(30, 99, 58, 0.14)', color: '#1E633A' },
  completed: { label: 'Готов! Приятного аппетита', bg: 'rgba(16, 185, 129, 0.18)', color: '#065F46' },
  canceled: { label: 'Отменён', bg: 'rgba(220, 38, 38, 0.14)', color: '#991B1B' },
};

function makeCartKey(itemId, optionIds = []) {
  const sorted = [...optionIds].sort((a, b) => a - b);
  return `${itemId}::${sorted.join(',')}`;
}

export function MenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const cafeParam = searchParams.get('cafe');
  const tableParam = searchParams.get('table');
  const parsedTable =
    tableParam && /^\d+$/.test(tableParam.trim()) ? Number.parseInt(tableParam, 10) : null;

  const [activeCafe, setActiveCafe] = useState(null);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeCategoryId, setActiveCategoryId] = useState(null);
  const [cart, setCart] = useState({});
  const [selectedItem, setSelectedItem] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);
  const [cartBump, setCartBump] = useState(false);
  const prevTotalCountRef = useRef(0);

  const sectionRefs = useRef({});
  const navPillRefs = useRef({});
  const navScrollRef = useRef(null);
  const activeCategoryIdRef = useRef(null);
  const isManualScrollingRef = useRef(false);

  const centerCategoryPill = useCallback((catId) => {
    const container = navScrollRef.current;
    const pill = navPillRefs.current[catId];
    if (!container || !pill) return;
    const targetLeft = pill.offsetLeft - (container.clientWidth - pill.clientWidth) / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, []);

  const tablesCount = activeCafe?.tables_count || 0;
  const isInvalidTableParam =
    Boolean(tableParam) &&
    (!parsedTable || parsedTable < 1 || (tablesCount > 0 && parsedTable > tablesCount));
  const lockedTable =
    parsedTable && parsedTable >= 1 && tablesCount > 0 && parsedTable <= tablesCount
      ? parsedTable
      : null;

  // Если в URL передан несуществующий номер стола (напр. ?table=100), сбрасываем его в гостевой режим
  useEffect(() => {
    if (loading || !activeCafe || !isInvalidTableParam) return;
    const next = new URLSearchParams(searchParams);
    next.delete('table');
    setSearchParams(next, { replace: true });
  }, [loading, activeCafe, isInvalidTableParam, searchParams, setSearchParams]);

  // Загружаем меню и стоп-лист выбранной точки
  const loadMenu = useCallback(async (targetCafeId) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getMenu(targetCafeId);
      setActiveCafe(data.cafe);
      setCategories(data.categories || []);
      setItems(data.items || []);
      if (data.categories?.length > 0) {
        const firstId = data.categories[0].id;
        setActiveCategoryId((prev) => prev ?? firstId);
        if (activeCategoryIdRef.current === null) {
          activeCategoryIdRef.current = firstId;
        }
      }
    } catch (err) {
      setError(err.message || 'Не удалось загрузить меню.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenu(cafeParam);
  }, [cafeParam, loadMenu]);

  // Автообновление статуса на экране успеха заказа
  useEffect(() => {
    if (!createdOrder) return;
    if (createdOrder.status === 'completed' || createdOrder.status === 'canceled') return;

    const pollStatus = async () => {
      try {
        const fresh = await api.getOrder(createdOrder.id);
        setCreatedOrder(fresh);
        saveActiveOrder(fresh);
      } catch {
        // ignore transient errors
      }
    };

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollStatus();
      }
    }, 6000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pollStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [createdOrder]);

  // Подсветка активной категории при прокрутке
  useEffect(() => {
    if (categories.length === 0 || createdOrder) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (isManualScrollingRef.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = Number(visible[0].target.getAttribute('data-category-id'));
          if (id && id !== activeCategoryIdRef.current) {
            activeCategoryIdRef.current = id;
            setActiveCategoryId(id);
            centerCategoryPill(id);
          }
        }
      },
      {
        rootMargin: '-120px 0px -60% 0px',
        threshold: 0.05,
      },
    );

    categories.forEach((cat) => {
      const node = sectionRefs.current[cat.id];
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [categories, items, createdOrder, centerCategoryPill]);

  const handleScrollToCategory = (catId) => {
    activeCategoryIdRef.current = catId;
    setActiveCategoryId(catId);
    const node = sectionRefs.current[catId];
    if (!node) return;
    isManualScrollingRef.current = true;
    const top = node.getBoundingClientRect().top + window.scrollY - 76;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    centerCategoryPill(catId);
    window.setTimeout(() => {
      isManualScrollingRef.current = false;
    }, 650);
  };

  const handleAdd = (item) => {
    if (item.is_stopped) return;
    const key = makeCartKey(item.id, []);
    setCart((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          key,
          itemId: item.id,
          optionIds: [],
          selectedOptions: [],
          quantity: (existing?.quantity || 0) + 1,
        },
      };
    });
  };

  const handleAddConfigured = (item, selectedOptions = []) => {
    if (item.is_stopped) return;
    const optionIds = selectedOptions.map((o) => o.id).sort((a, b) => a - b);
    const key = makeCartKey(item.id, optionIds);
    setCart((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          key,
          itemId: item.id,
          optionIds,
          selectedOptions,
          quantity: (existing?.quantity || 0) + 1,
        },
      };
    });
  };

  const handleDecrement = (item) => {
    const key = makeCartKey(item.id, []);
    handleDecrementKey(key);
  };

  const handleIncrementKey = (key) => {
    setCart((prev) => {
      const entry = prev[key];
      if (!entry) return prev;
      return {
        ...prev,
        [key]: { ...entry, quantity: entry.quantity + 1 },
      };
    });
  };

  const handleDecrementKey = (key) => {
    setCart((prev) => {
      const entry = prev[key];
      if (!entry) return prev;
      if (entry.quantity <= 1) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return {
        ...prev,
        [key]: { ...entry, quantity: entry.quantity - 1 },
      };
    });
  };

  const handleClearCart = () => setCart({});

  const itemsById = useMemo(() => {
    const map = {};
    items.forEach((item) => {
      map[item.id] = item;
    });
    return map;
  }, [items]);

  const itemQuantityById = useMemo(() => {
    const map = {};
    Object.values(cart).forEach((entry) => {
      map[entry.itemId] = (map[entry.itemId] || 0) + entry.quantity;
    });
    return map;
  }, [cart]);

  const groupedCategories = useMemo(() => {
    return categories
      .map((category) => {
        const catItems = items.filter((item) => item.category_id === category.id);
        // Стоп-лист всегда в конце категории
        const ordered = [...catItems].sort((a, b) => Number(a.is_stopped) - Number(b.is_stopped));
        return {
          ...category,
          items: ordered,
        };
      })
      .filter((group) => group.items.length > 0);
  }, [categories, items]);

  const cartItems = useMemo(() => {
    return Object.values(cart)
      .map((entry) => {
        const item = itemsById[entry.itemId];
        if (!item) return null;
        const extra = (entry.selectedOptions || []).reduce(
          (sum, opt) => sum + Number(opt.price_delta || 0),
          0,
        );
        return {
          key: entry.key,
          item,
          quantity: entry.quantity,
          optionIds: entry.optionIds || [],
          optionsSummary: (entry.selectedOptions || []).map((o) => o.name).join(', '),
          unitPrice: Number(item.price) + extra,
        };
      })
      .filter(Boolean);
  }, [cart, itemsById]);

  const totalCount = useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartItems],
  );

  const totalPrice = useMemo(
    () => cartItems.reduce((sum, entry) => sum + entry.unitPrice * entry.quantity, 0),
    [cartItems],
  );

  useEffect(() => {
    if (totalCount > 0 && prevTotalCountRef.current !== totalCount && prevTotalCountRef.current > 0) {
      setCartBump(true);
      const t = window.setTimeout(() => setCartBump(false), 320);
      prevTotalCountRef.current = totalCount;
      return () => window.clearTimeout(t);
    }
    prevTotalCountRef.current = totalCount;
    return undefined;
  }, [totalCount]);

  const handleSubmitOrder = async (payload) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const order = await api.createOrder(payload);
      setCreatedOrder(order);
      saveActiveOrder(order);
      window.dispatchEvent(new Event('ariya-active-order-changed'));
      setCart({});
      setCartOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err.message || 'Не удалось оформить заказ. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const theme = activeCafe?.theme_slug === 'loft' ? 'loft' : 'classic';

  // Экран успеха после оформления заказа
  if (createdOrder) {
    const statusInfo = STATUS_BADGE[createdOrder.status] || STATUS_BADGE.new;
    return (
      <MobileShell theme={theme}>
        <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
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
            Заказ #{createdOrder.display_number || createdOrder.id} принят!
          </h1>
          <p
            className="mt-1.5 text-sm animate-fade-up"
            style={{ color: 'var(--text-secondary)', '--delay': '100ms' }}
          >
            {createdOrder.cafe_name} • {getShortAddress(createdOrder.cafe_address)}
          </p>

          <div
            className="mt-5 inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold animate-fade-up"
            style={{ backgroundColor: statusInfo.bg, color: statusInfo.color, '--delay': '140ms' }}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span className="whitespace-pre-line text-center leading-snug">{statusInfo.label}</span>
          </div>

          <div
            className="mt-6 w-full rounded-3xl p-5 text-left shadow-card animate-fade-up"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              '--delay': '190ms',
            }}
          >
            <div className="flex items-center justify-between pb-3" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Получение
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold text-white"
                style={{
                  backgroundColor:
                    createdOrder.order_type === 'takeaway'
                      ? 'var(--accent-danger)'
                      : 'var(--accent-primary)',
                }}
              >
                {createdOrder.order_type === 'takeaway' ? (
                  <>
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>На вынос</span>
                  </>
                ) : (
                  <>
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    <span>Стол №{createdOrder.table_number}</span>
                  </>
                )}
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {createdOrder.items.map((item, idx) => (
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
              <span>{formatPrice(createdOrder.total_price)}</span>
            </div>

            <div className="mt-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Оплата: {createdOrder.payment_method_display}
            </div>
            {createdOrder.comment && (
              <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                Комментарий: {createdOrder.comment}
              </div>
            )}
          </div>

          <div className="safe-pb mt-6 flex w-full flex-col items-center gap-2 animate-fade-up" style={{ '--delay': '240ms' }}>
            <button
              type="button"
              onClick={() => setCreatedOrder(null)}
              className="btn-press flex h-12 w-full items-center justify-center rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Вернуться в меню
            </button>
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
        </div>
      </MobileShell>
    );
  }

  return (
    <MobileShell theme={theme}>
      {/* Шапка страницы меню */}
      <header className="px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            aria-label="На главную"
            className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div className="min-w-0 flex-1 text-center">
            <div
              className="font-display text-2xl font-bold leading-none"
              style={{ color: 'var(--text-heading)' }}
            >
              Ария
            </div>
            <div
              className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--accent-secondary)' }}
            >
              {activeCafe?.concept_subtitle || 'Мастерская сладостей'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadMenu(activeCafe?.id || cafeParam)}
            aria-label="Обновить меню"
            className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Бейдж режима и текущей точки (без переключателя, чтобы не заказать не туда) */}
        {lockedTable ? (
          <div
            className="mt-3 flex items-center justify-between rounded-2xl px-4 py-3 text-white shadow-sm"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 opacity-90" />
              <span className="truncate text-sm font-semibold">
                {getShortAddress(activeCafe?.address)} • Стол №{lockedTable}
              </span>
            </div>
            <span className="ml-2 shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
              QR
            </span>
          </div>
        ) : (
          <div
            className="mt-3 flex items-center justify-between gap-2 rounded-2xl px-4 py-3"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                <span className="truncate">{getShortAddress(activeCafe?.address)}</span>
              </div>
              {activeCafe?.working_hours && (
                <div className="mt-0.5 pl-[22px] text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {activeCafe.working_days || 'Ежедневно'} {activeCafe.working_hours}
                </div>
              )}
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--badge-bg)',
                color: 'var(--badge-text)',
              }}
            >
              <Sparkles className="h-3 w-3" />
              <span>Гостевой</span>
            </span>
          </div>
        )}

        <MenuQuickActions cafe={activeCafe} lockedTable={lockedTable} />
      </header>

      {/* Липкая горизонтальная панель категорий */}
      {groupedCategories.length > 0 && (
        <nav
          aria-label="Категории меню"
          className="sticky top-0 z-30 backdrop-blur-md transition-colors duration-300"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-primary) 92%, transparent)',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div
            ref={navScrollRef}
            className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-2.5"
          >
            {groupedCategories.map((cat) => {
              const active = activeCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    navPillRefs.current[cat.id] = el;
                  }}
                  type="button"
                  onClick={() => handleScrollToCategory(cat.id)}
                  className={`btn-press h-11 shrink-0 rounded-full px-4 text-sm font-semibold whitespace-nowrap ${
                    active ? 'text-white shadow-sm' : 'hover:brightness-95'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--accent-primary)' }
                      : {
                          backgroundColor: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                        }
                  }
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Основной список блюд (сетка 2 колонки) */}
      <main className={`flex-1 px-4 pt-4 ${totalCount > 0 ? 'pb-28' : 'pb-10'}`}>
        {loading && (
          <div className="grid grid-cols-2 gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-2xl"
                style={{ backgroundColor: 'var(--bg-card)' }}
              />
            ))}
          </div>
        )}

        {error && !loading && (
          <div className="rounded-2xl bg-red-50 p-5 text-center text-sm font-medium text-red-700">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => loadMenu(cafeParam)}
              className="mt-3 h-11 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white"
            >
              Повторить
            </button>
          </div>
        )}

        {!loading && !error && (
          <div className="space-y-7">
            {groupedCategories.map((category) => (
              <section
                key={category.id}
                data-category-id={category.id}
                ref={(el) => {
                  sectionRefs.current[category.id] = el;
                }}
                className="scroll-mt-20"
              >
                <div className="mb-3 flex items-baseline justify-between">
                  <h2
                    className="text-xl font-extrabold tracking-tight"
                    style={{ color: 'var(--text-heading)' }}
                  >
                    {category.name}
                  </h2>
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {pluralizeItems(category.items.length)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {category.items.map((item, idx) => (
                    <MenuItemCard
                      key={`${activeCafe?.id}-${item.id}`}
                      item={item}
                      index={idx}
                      quantity={itemQuantityById[item.id] || 0}
                      onOpen={setSelectedItem}
                      onAdd={handleAdd}
                      onDecrement={handleDecrement}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Плавающая нижняя кнопка корзины (Thumb Zone) */}
      {totalCount > 0 && (
        <div className="safe-bottom-offset pointer-events-none fixed left-0 right-0 z-40 flex justify-center px-4 animate-cart-in">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className={`btn-press-soft pointer-events-auto flex h-14 w-full max-w-[448px] items-center justify-between rounded-2xl px-4 text-white shadow-float hover:brightness-105 ${
              cartBump ? 'animate-cart-bump' : ''
            }`}
            style={{ backgroundColor: 'var(--accent-primary)' }}
          >
            <span
              key={totalCount}
              className="animate-count-pop h-8 min-w-[32px] items-center justify-center rounded-xl bg-white/20 px-2 text-sm font-bold"
            >
              {totalCount}
            </span>
            <span className="text-base font-bold">Корзина</span>
            <span
              key={totalPrice}
              className="animate-count-pop text-base font-extrabold"
            >
              {formatPrice(totalPrice)}
            </span>
          </button>
        </div>
      )}

      {/* Плавающая плашка активного заказа внизу экрана */}
      <ActiveOrderBar
        cafeId={activeCafe?.id}
        liftAboveCart={totalCount > 0}
        onOpenOrder={(freshOrder) => {
          setCreatedOrder(freshOrder);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Bottom Sheet: детальная карточка блюда */}
      <ItemDetailSheet
        item={selectedItem}
        quantity={selectedItem ? itemQuantityById[selectedItem.id] || 0 : 0}
        onClose={() => setSelectedItem(null)}
        onAdd={handleAdd}
        onDecrement={handleDecrement}
        onAddConfigured={handleAddConfigured}
      />

      {/* Bottom Sheet: корзина и оформление */}
      <CartSheet
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cafe={activeCafe}
        lockedTable={lockedTable}
        cartItems={cartItems}
        totalPrice={totalPrice}
        onIncrementKey={handleIncrementKey}
        onDecrementKey={handleDecrementKey}
        onClearCart={handleClearCart}
        onSubmitOrder={handleSubmitOrder}
        submitting={submitting}
        submitError={submitError}
      />
    </MobileShell>
  );
}
