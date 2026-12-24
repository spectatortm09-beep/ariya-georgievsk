import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Coffee,
  CreditCard,
  LogOut,
  Phone,
  RefreshCw,
  Settings,
  ShoppingBag,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import { api, getStaffToken, setStaffToken } from '../api/client';
import {
  formatClockTime,
  formatDuration,
  formatPrice,
  formatWaitTime,
  getShortAddress,
} from '../utils/format';
import { playOrderBell, unlockAudio } from '../utils/sound';

const CAFE_ACCENT = {
  classic: {
    bar: '#1E633A',
    badgeBg: 'rgba(30, 99, 58, 0.12)',
    badgeText: '#1E633A',
    label: 'Пушкина, 68',
  },
  loft: {
    bar: '#873523',
    badgeBg: 'rgba(135, 53, 35, 0.12)',
    badgeText: '#873523',
    label: 'Калинина, 105/1',
  },
};

const STATUS_META = {
  new: { label: 'Новый', bg: '#FEF3C7', text: '#92400E', border: '#F59E0B' },
  in_progress: { label: 'Готовится', bg: '#DBEAFE', text: '#1E40AF', border: '#3B82F6' },
  completed: { label: 'Выполнен', bg: '#D1FAE5', text: '#065F46', border: '#10B981' },
  canceled: { label: 'Отменён', bg: '#FEE2E2', text: '#991B1B', border: '#EF4444' },
};

const STATUS_FILTERS = [
  { id: 'active', label: 'Активные' },
  { id: 'new', label: 'Новые' },
  { id: 'in_progress', label: 'Готовятся' },
  { id: 'completed', label: 'Выполненные' },
  { id: 'canceled', label: 'Отменённые' },
  { id: 'calls', label: 'Вызовы' },
  { id: 'all', label: 'Все' },
];

function splitOrderComment(rawComment = '') {
  if (!rawComment) return { pickupTime: '', commentText: '' };
  const lines = rawComment
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  let pickupTime = '';
  const rest = [];
  lines.forEach((line) => {
    if (line.toLowerCase().startsWith('время получения:')) {
      pickupTime = line.slice(line.indexOf(':') + 1).trim();
    } else {
      rest.push(line);
    }
  });
  return {
    pickupTime,
    commentText: rest.join(' '),
  };
}

export function StaffPage() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [cafes, setCafes] = useState([]);
  const [cafeFilter, setCafeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [orders, setOrders] = useState([]);
  const [waiterCalls, setWaiterCalls] = useState([]);
  const [resolvingCallId, setResolvingCallId] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [pollError, setPollError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const knownNewOrderIdsRef = useRef(null);
  const knownCallIdsRef = useRef(null);
  const soundEnabledRef = useRef(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Проверка сохранённого токена при открытии
  useEffect(() => {
    const token = getStaffToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .staffMe()
      .then((me) => setUser(me))
      .catch(() => {
        setStaffToken('');
        setUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    api
      .getCafes()
      .then((data) => setCafes(data))
      .catch(() => {});
  }, []);

  // Тикающий таймер ожидания (каждую секунду)
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [user]);

  const assignedCafe = user?.assigned_cafe || null;
  const effectiveCafeFilter = assignedCafe ? String(assignedCafe.id) : cafeFilter;

  const fetchOrders = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadingOrders(true);
    try {
      const [data, callsData] = await Promise.all([
        api.getStaffOrders({
          cafe: effectiveCafeFilter,
          status: 'all',
        }),
        api.getStaffWaiterCalls({
          cafe: effectiveCafeFilter,
          includeResolved: true,
        }),
      ]);

      setOrders(data);
      setWaiterCalls(callsData);
      setPollError('');
      setLastUpdated(new Date());

      let shouldRing = false;

      // Детектируем появление новых заказов со статусом new
      const currentNewIds = new Set(
        data.filter((order) => order.status === 'new').map((order) => order.id),
      );
      if (knownNewOrderIdsRef.current !== null) {
        currentNewIds.forEach((id) => {
          if (!knownNewOrderIdsRef.current.has(id)) {
            shouldRing = true;
          }
        });
      }
      knownNewOrderIdsRef.current = currentNewIds;

      // Детектируем появление новых активных вызовов официанта
      const currentCallIds = new Set(
        callsData.filter((c) => !c.is_resolved).map((c) => c.id),
      );
      if (knownCallIdsRef.current !== null) {
        currentCallIds.forEach((id) => {
          if (!knownCallIdsRef.current.has(id)) {
            shouldRing = true;
          }
        });
      }
      knownCallIdsRef.current = currentCallIds;

      if (shouldRing && soundEnabledRef.current) {
        playOrderBell();
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setStaffToken('');
        setUser(null);
      } else {
        setPollError(err.message || 'Ошибка обновления заказов');
      }
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  }, [effectiveCafeFilter]);

  // Автоматический short polling каждые 3 секунды (не долбит сервер при свёрнутой вкладке)
  useEffect(() => {
    if (!user) return undefined;
    fetchOrders();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchOrders({ silent: true });
      }
    }, 3000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchOrders({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, fetchOrders]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await api.staffLogin(username, password);
      setStaffToken(res.token);
      setUser(res.user);
      setPassword('');
      knownNewOrderIdsRef.current = null;
    } catch (err) {
      setLoginError(err.message || 'Не удалось войти.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.staffLogout();
    } catch {
      // ignore
    }
    setStaffToken('');
    setUser(null);
    setOrders([]);
    setWaiterCalls([]);
    knownNewOrderIdsRef.current = null;
    knownCallIdsRef.current = null;
  };

  const handleResolveCall = async (callId) => {
    setResolvingCallId(callId);
    try {
      const updated = await api.resolveWaiterCall(callId);
      setWaiterCalls((prev) =>
        prev.map((c) =>
          c.id === callId
            ? {
                ...c,
                is_resolved: true,
                resolved_at: updated.resolved_at,
                response_seconds: updated.response_seconds,
              }
            : c,
        ),
      );
      if (knownCallIdsRef.current) {
        knownCallIdsRef.current.delete(callId);
      }
    } catch (err) {
      setPollError(err.message || 'Не удалось закрыть вызов.');
    } finally {
      setResolvingCallId(null);
    }
  };

  const activeWaiterCalls = useMemo(
    () => waiterCalls.filter((c) => !c.is_resolved),
    [waiterCalls],
  );

  const handleToggleSound = async () => {
    if (!soundEnabled) {
      const ok = await unlockAudio();
      if (ok) {
        setSoundEnabled(true);
        playOrderBell();
      }
    } else {
      setSoundEnabled(false);
    }
  };

  const handleChangeStatus = async (orderId, nextStatus) => {
    setUpdatingId(orderId);
    try {
      const updated = await api.updateOrderStatus(orderId, nextStatus);
      setOrders((prev) => prev.map((order) => (order.id === orderId ? updated : order)));
      if (updated.status !== 'new' && knownNewOrderIdsRef.current) {
        knownNewOrderIdsRef.current.delete(orderId);
      }
    } catch (err) {
      setPollError(err.message || 'Не удалось обновить статус.');
    } finally {
      setUpdatingId(null);
    }
  };

  const visibleOrders = useMemo(() => {
    if (statusFilter === 'active') {
      return orders.filter((order) => order.status === 'new' || order.status === 'in_progress');
    }
    if (statusFilter === 'all' || statusFilter === 'calls') {
      return orders;
    }
    return orders.filter((order) => order.status === statusFilter);
  }, [orders, statusFilter]);

  const counts = useMemo(() => {
    const res = { new: 0, in_progress: 0 };
    orders.forEach((order) => {
      if (order.status === 'new') res.new += 1;
      if (order.status === 'in_progress') res.in_progress += 1;
    });
    return res;
  }, [orders]);

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F2EF] text-[#1F1F1E]">
        <div className="text-sm font-semibold opacity-70">Загрузка панели персонала...</div>
      </div>
    );
  }

  // Экран авторизации
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F2EF] p-4 text-[#1F1F1E]">
        <div className="w-full max-w-md rounded-3xl border border-[#96918A]/35 bg-white p-7 shadow-card">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E633A] text-white">
              <Coffee className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#3E2B45]">Ария • Заказы</h1>
              <p className="text-xs font-medium text-[#625F59]">Live-экран для бариста и персонала</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-user" className="mb-1 block text-xs font-semibold text-[#625F59]">
                Логин
              </label>
              <input
                id="staff-user"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="h-12 w-full rounded-xl border border-[#96918A]/45 bg-[#FAF6F0] px-4 text-base outline-none focus:border-[#1E633A]"
              />
            </div>

            <div>
              <label htmlFor="staff-pass" className="mb-1 block text-xs font-semibold text-[#625F59]">
                Пароль
              </label>
              <input
                id="staff-pass"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-12 w-full rounded-xl border border-[#96918A]/45 bg-[#FAF6F0] px-4 text-base outline-none focus:border-[#1E633A]"
              />
            </div>

            {loginError && (
              <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#1E633A] text-base font-bold text-white transition hover:bg-[#174F2E] active:scale-[0.99] disabled:opacity-60"
            >
              {loginLoading ? 'Входим...' : 'Войти'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link to="/" className="text-xs font-semibold text-[#7C633E] hover:underline">
              ← Вернуться на клиентскую главную
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F2EF] text-[#1F1F1E]">
      {/* Верхняя строка шапки (скроллится, не съедает экран телефона) */}
      <div className="border-b border-[#96918A]/25 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E633A] text-white sm:h-10 sm:w-10 sm:rounded-2xl"
              title="На главную"
            >
              <Coffee className="h-4 w-4 sm:h-5 sm:w-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-base font-extrabold leading-tight text-[#1F1F1E] sm:text-lg">
                  Заказы
                </h1>
                {counts.new > 0 && (
                  <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                    +{counts.new}
                  </span>
                )}
              </div>
              <p className="hidden text-xs font-medium text-[#625F59] sm:block">
                Автообновление каждые 3 сек
                {lastUpdated ? ` • обновлено ${lastUpdated.toLocaleTimeString('ru-RU')}` : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/manage"
              title="Управление меню и стоп-листом"
              className="btn-press flex h-9 items-center gap-1.5 rounded-xl bg-[#3E2B45] px-2.5 text-xs font-semibold text-white sm:h-10 sm:px-3.5 sm:text-sm"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Управление</span>
            </Link>

            <button
              type="button"
              onClick={handleToggleSound}
              title={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              className={`btn-press flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold sm:h-10 sm:px-3.5 sm:text-sm ${
                soundEnabled
                  ? 'bg-[#1E633A] text-white'
                  : 'border border-[#96918A]/40 bg-[#FAF6F0] text-[#1F1F1E]'
              }`}
            >
              {soundEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              <span className="hidden sm:inline">
                {soundEnabled ? 'Звук включён' : 'Включить звук'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fetchOrders()}
              aria-label="Обновить сейчас"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-[#96918A]/40 bg-white text-[#1F1F1E] sm:h-10 sm:w-10"
            >
              <RefreshCw className={`h-4 w-4 ${loadingOrders ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Выйти"
              className="btn-press flex h-9 w-9 items-center justify-center gap-1.5 rounded-xl border border-[#96918A]/40 bg-white text-[#625F59] hover:text-red-700 sm:h-10 sm:w-auto sm:px-3 sm:text-sm sm:font-semibold"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Выйти</span>
            </button>
          </div>
        </div>
      </div>

      {/* Компактная липкая панель фильтров */}
      <header className="sticky top-0 z-30 border-b border-[#96918A]/30 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-2.5">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {assignedCafe ? (
              (() => {
                const accent = CAFE_ACCENT[assignedCafe.theme_slug] || CAFE_ACCENT.classic;
                return (
                  <div
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white sm:h-9 sm:rounded-xl sm:px-3.5 sm:text-sm"
                    style={{ backgroundColor: accent.bar }}
                  >
                    <span className="h-2 w-2 rounded-full bg-white" />
                    <span>{accent.label}</span>
                  </div>
                );
              })()
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setCafeFilter('all')}
                  className={`btn-press h-8 shrink-0 rounded-lg px-3 text-xs font-semibold sm:h-9 sm:rounded-xl sm:px-3.5 sm:text-sm ${
                    cafeFilter === 'all'
                      ? 'bg-[#1F1F1E] text-white'
                      : 'border border-[#96918A]/35 bg-white text-[#1F1F1E]'
                  }`}
                >
                  Все
                </button>
                {cafes.map((cafe) => {
                  const accent = CAFE_ACCENT[cafe.theme_slug] || CAFE_ACCENT.classic;
                  const active = String(cafeFilter) === String(cafe.id);
                  return (
                    <button
                      key={cafe.id}
                      type="button"
                      onClick={() => setCafeFilter(String(cafe.id))}
                      className={`btn-press flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold sm:h-9 sm:rounded-xl sm:px-3.5 sm:text-sm ${
                        active ? 'text-white' : 'border border-[#96918A]/35 bg-white text-[#1F1F1E]'
                      }`}
                      style={active ? { backgroundColor: accent.bar } : undefined}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: active ? '#FFFFFF' : accent.bar }}
                      />
                      <span>{accent.label}</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          <div className="no-scrollbar flex gap-1 overflow-x-auto">
            {STATUS_FILTERS.map((sf) => {
              const active = statusFilter === sf.id;
              const badgeCount =
                sf.id === 'active' || sf.id === 'new'
                  ? counts.new
                  : sf.id === 'calls'
                    ? activeWaiterCalls.length
                    : 0;
              return (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => setStatusFilter(sf.id)}
                  className={`btn-press flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold sm:h-9 sm:rounded-xl sm:px-3 sm:text-xs ${
                    active
                      ? 'bg-[#3E2B45] text-white'
                      : badgeCount > 0
                        ? 'border border-amber-400 bg-amber-50 text-amber-900'
                        : 'bg-[#FAF6F0] text-[#5A635C] hover:text-[#1F1F1E]'
                  }`}
                >
                  <span>{sf.label}</span>
                  {badgeCount > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold text-white">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto min-h-[calc(100vh-140px)] max-w-7xl px-3 py-3 sm:px-6 sm:py-5">
        {pollError && (
          <div className="mb-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {pollError}
          </div>
        )}

        {/* Заметный баннер, если бариста на другой вкладке, но пришёл новый заказ */}
        {counts.new > 0 &&
          statusFilter !== 'active' &&
          statusFilter !== 'new' &&
          statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className="btn-press mb-4 flex w-full items-center justify-between gap-2 rounded-2xl border-2 border-amber-400 bg-amber-500 px-4 py-3 text-left text-white shadow-card animate-new-pulse"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <Bell className="h-4 w-4 shrink-0" />
                <span>
                  {counts.new === 1
                    ? 'Поступил новый заказ!'
                    : `Новых заказов: ${counts.new}!`}
                </span>
              </div>
              <span className="shrink-0 rounded-xl bg-white/25 px-3 py-1 text-xs font-bold">
                Показать →
              </span>
            </button>
          )}

        {/* Активные вызовы официанта */}
        {activeWaiterCalls.length > 0 && statusFilter !== 'calls' && (
          <section className="mb-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-amber-800">
              <BellRing className="h-4 w-4" />
              <span>Вызовы официанта ({activeWaiterCalls.length})</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {activeWaiterCalls.map((call) => {
                const cafeAccent = CAFE_ACCENT[call.cafe_theme] || CAFE_ACCENT.classic;
                const busy = resolvingCallId === call.id;
                return (
                  <div
                    key={call.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-3.5 shadow-card animate-new-pulse"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-lg px-2.5 py-0.5 text-xs font-extrabold text-white"
                          style={{ backgroundColor: cafeAccent.bar }}
                        >
                          СТОЛ №{call.table_number}
                        </span>
                        <span
                          className="rounded-lg px-2 py-0.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: cafeAccent.badgeBg,
                            color: cafeAccent.badgeText,
                          }}
                        >
                          {cafeAccent.label}
                        </span>
                      </div>
                      {call.note && (
                        <div className="mt-1.5 text-sm font-semibold text-[#1F1F1E]">
                          {call.note}
                        </div>
                      )}
                      <div className="mt-1 text-xs font-semibold text-amber-900/75">
                        {formatClockTime(call.created_at)} • ждёт {formatWaitTime(call.created_at, nowMs)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResolveCall(call.id)}
                      className="btn-press flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{busy ? '...' : 'Принято'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {statusFilter === 'calls' ? (
          waiterCalls.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#96918A]/50 bg-white/70 py-16 text-center">
              <BellRing className="h-10 w-10 text-[#96918A]" />
              <p className="mt-3 text-lg font-bold text-[#1F1F1E]">Вызовов пока не было</p>
              <p className="mt-1 text-sm text-[#625F59]">
                Здесь сохраняется вся история вызовов официанта и время реакции.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {waiterCalls.map((call, idx) => {
                const cafeAccent = CAFE_ACCENT[call.cafe_theme] || CAFE_ACCENT.classic;
                const busy = resolvingCallId === call.id;
                return (
                  <article
                    key={call.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-card ${
                      call.is_resolved
                        ? 'border-[#96918A]/35 bg-white animate-fade-up'
                        : 'border-amber-400 bg-amber-50 animate-new-pulse'
                    }`}
                    style={{ '--delay': `${Math.min(idx, 6) * 35}ms` }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-lg px-2.5 py-0.5 text-xs font-extrabold text-white"
                            style={{ backgroundColor: cafeAccent.bar }}
                          >
                            СТОЛ №{call.table_number}
                          </span>
                          <span
                            className="rounded-lg px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: cafeAccent.badgeBg,
                              color: cafeAccent.badgeText,
                            }}
                          >
                            {cafeAccent.label}
                          </span>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            call.is_resolved
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-200 text-amber-900'
                          }`}
                        >
                          {call.is_resolved ? 'Закрыт' : 'Ждёт'}
                        </span>
                      </div>

                      {call.note && (
                        <div className="mt-2 text-sm font-semibold text-[#1F1F1E]">
                          {call.note}
                        </div>
                      )}

                      <div className="mt-2 text-xs font-semibold text-[#625F59]">
                        Вызов в {formatClockTime(call.created_at)}
                        {call.is_resolved && call.response_seconds !== null ? (
                          <span className="text-emerald-700">
                            {' '}• реакция {formatDuration(call.response_seconds)}
                          </span>
                        ) : (
                          <span className="text-amber-800">
                            {' '}• ждёт {formatWaitTime(call.created_at, nowMs)}
                          </span>
                        )}
                      </div>
                    </div>

                    {!call.is_resolved && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolveCall(call.id)}
                        className="btn-press flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{busy ? '...' : 'Принято'}</span>
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )
        ) : visibleOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#96918A]/50 bg-white/70 py-16 text-center">
            <Clock className="h-10 w-10 text-[#96918A]" />
            <p className="mt-3 text-lg font-bold text-[#1F1F1E]">Заказов пока нет</p>
            <p className="mt-1 text-sm text-[#625F59]">
              Как только гость оформит заказ, он появится здесь автоматически.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
            {visibleOrders.map((order, idx) => {
              const cafeAccent = CAFE_ACCENT[order.cafe_theme] || CAFE_ACCENT.classic;
              const statusMeta = STATUS_META[order.status] || STATUS_META.new;
              const isTakeaway = order.order_type === 'takeaway';
              const isBusy = updatingId === order.id;

              return (
                <article
                  key={order.id}
                  className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-card sm:rounded-3xl ${
                    order.status === 'new'
                      ? 'border-amber-400 animate-new-pulse'
                      : 'border-[#96918A]/35 animate-fade-up'
                  }`}
                  style={{ '--delay': `${Math.min(idx, 6) * 40}ms` }}
                >
                  {/* Цветовая метка кофейни сверху */}
                  <div className="h-1.5 w-full" style={{ backgroundColor: cafeAccent.bar }} />

                  <div className="flex flex-1 flex-col p-3 sm:p-4">
                    {/* Заголовок: номер заказа, точка, статус */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-base font-extrabold text-[#1F1F1E] sm:text-lg">
                            #{order.display_number || order.id}
                          </span>
                          <span
                            className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: cafeAccent.badgeBg,
                              color: cafeAccent.badgeText,
                            }}
                          >
                            {cafeAccent.label}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#625F59]">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{formatClockTime(order.created_at)}</span>
                          {(order.status === 'new' || order.status === 'in_progress') && (
                            <span className="font-bold text-[#873523]">
                              • {formatWaitTime(order.created_at, nowMs)}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: statusMeta.bg,
                          color: statusMeta.text,
                          border: `1px solid ${statusMeta.border}`,
                        }}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Компактный бейдж СТОЛ №X или НА ВЫНОС */}
                    <div className="mt-2">
                      {isTakeaway ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EA580C] px-3 py-1.5 text-white">
                          <div className="flex items-center gap-1.5 text-sm font-extrabold tracking-wide">
                            <ShoppingBag className="h-4 w-4" />
                            <span>НА ВЫНОС</span>
                          </div>
                          {order.customer_name && (
                            <span className="text-xs font-semibold">{order.customer_name}</span>
                          )}
                        </div>
                      ) : (
                        <div
                          className="flex items-center justify-between rounded-xl px-3 py-1.5 text-white"
                          style={{ backgroundColor: cafeAccent.bar }}
                        >
                          <div className="flex items-center gap-1.5 text-sm font-extrabold tracking-wide">
                            <UtensilsCrossed className="h-4 w-4" />
                            <span>СТОЛ №{order.table_number}</span>
                          </div>
                          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                            {order.order_type === 'qr_table' ? 'QR' : 'Гостевой'}
                          </span>
                        </div>
                      )}

                      {isTakeaway && order.customer_phone && (
                        <a
                          href={`tel:${order.customer_phone.replace(/[^\d+]/g, '')}`}
                          className="mt-1.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 text-xs font-bold text-orange-800 transition active:scale-[0.98]"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>{order.customer_phone}</span>
                        </a>
                      )}
                    </div>

                    {/* Состав заказа */}
                    <ul className="mt-2.5 space-y-1 border-y border-[#96918A]/20 py-2">
                      {order.items.map((item, idx) => (
                        <li
                          key={`${order.id}-${idx}`}
                          className="flex items-start justify-between gap-2 text-[13px] leading-snug"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[#1F1F1E]">
                              {item.name}{' '}
                              <span className="rounded bg-[#F4F2EF] px-1 py-0.5 text-xs font-extrabold">
                                ×{item.quantity}
                              </span>
                            </span>
                            {item.options_summary && (
                              <div className="text-[11px] font-medium text-[#7C633E]">
                                {item.options_summary}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 font-medium text-[#625F59]">
                            {formatPrice(item.line_total)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {/* Комментарий, оплата и сумма */}
                    <div className="mt-2 flex-1 space-y-1.5">
                      {order.comment &&
                        (() => {
                          const { pickupTime, commentText } = splitOrderComment(order.comment);
                          return (
                            <>
                              {pickupTime && (
                                <div className="flex items-center gap-1.5 rounded-lg bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-orange-800 border border-orange-200/70">
                                  <Clock className="h-3.5 w-3.5 shrink-0" />
                                  <span>Получение: {pickupTime}</span>
                                </div>
                              )}
                              {commentText && (
                                <div className="rounded-lg bg-[#FAF6F0] px-2.5 py-1.5 text-xs text-[#3E2B45]">
                                  <span className="font-bold">Комментарий: </span>
                                  {commentText}
                                </div>
                              )}
                            </>
                          );
                        })()}

                      {(order.wait_to_accept_seconds !== null && order.wait_to_accept_seconds !== undefined) ||
                      (order.total_duration_seconds !== null && order.total_duration_seconds !== undefined) ? (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 rounded-lg bg-[#F4F2EF] px-2.5 py-1.5 text-[11px] font-semibold text-[#5A635C]">
                          {order.wait_to_accept_seconds !== null && order.wait_to_accept_seconds !== undefined && (
                            <span>Принят: {formatDuration(order.wait_to_accept_seconds)}</span>
                          )}
                          {order.total_duration_seconds !== null && order.total_duration_seconds !== undefined && (
                            <span className="text-[#1E633A]">
                              Готовился: {formatDuration(order.cook_duration_seconds)} (всего{' '}
                              {formatDuration(order.total_duration_seconds)})
                            </span>
                          )}
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between text-sm">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#625F59]">
                          <CreditCard className="h-3.5 w-3.5" />
                          <span>{order.payment_method_display}</span>
                        </span>
                        <span className="text-base font-extrabold text-[#1F1F1E]">
                          {formatPrice(order.total_price)}
                        </span>
                      </div>
                    </div>

                    {/* Кнопки смены статуса */}
                    {(order.status === 'new' || order.status === 'in_progress') && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        {order.status === 'new' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleChangeStatus(order.id, 'in_progress')}
                            className="btn-press flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#1E633A] px-3 text-sm font-bold text-white hover:bg-[#174F2E] disabled:opacity-60 sm:h-11"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Принять</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleChangeStatus(order.id, 'completed')}
                            className="btn-press flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 sm:h-11"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Готово</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleChangeStatus(order.id, 'canceled')}
                          className="btn-press flex h-10 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-sm font-bold text-red-700 hover:bg-red-100 disabled:opacity-60 sm:h-11"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>Отменить</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
