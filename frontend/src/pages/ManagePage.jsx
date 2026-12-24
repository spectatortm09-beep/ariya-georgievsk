import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Check,
  Coffee,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Store,
  Trash2,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import { api, getStaffToken, resolveMediaUrl, setStaffToken } from '../api/client';
import { OptionsEditorModal } from '../components/OptionsEditorModal';
import { formatPrice } from '../utils/format';

const CAFE_BADGE = {
  classic: { label: 'Пушкина', bar: '#1E633A', bg: 'rgba(30, 99, 58, 0.12)', text: '#1E633A' },
  loft: { label: 'Калинина', bar: '#873523', bg: 'rgba(135, 53, 35, 0.12)', text: '#873523' },
};

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function parseWorkingDays(text = '') {
  const raw = (text || '').trim().toLowerCase();
  if (!raw || raw.includes('ежедневно')) return [...WEEKDAYS];
  const selected = new Set();
  const rangeMatch = raw.match(/(пн|вт|ср|чт|пт|сб|вс)\s*[–—-]\s*(пн|вт|ср|чт|пт|сб|вс)/g);
  if (rangeMatch) {
    rangeMatch.forEach((part) => {
      const m = part.match(/(пн|вт|ср|чт|пт|сб|вс)\s*[–—-]\s*(пн|вт|ср|чт|пт|сб|вс)/);
      if (m) {
        const start = WEEKDAYS.findIndex((d) => d.toLowerCase() === m[1]);
        const end = WEEKDAYS.findIndex((d) => d.toLowerCase() === m[2]);
        if (start >= 0 && end >= 0 && start <= end) {
          for (let i = start; i <= end; i += 1) selected.add(WEEKDAYS[i]);
        }
      }
    });
  }
  WEEKDAYS.forEach((d) => {
    if (raw.includes(d.toLowerCase())) selected.add(d);
  });
  return WEEKDAYS.filter((d) => selected.has(d));
}

function formatWorkingDays(days = []) {
  const ordered = WEEKDAYS.filter((d) => days.includes(d));
  if (ordered.length === 7) return 'Ежедневно';
  if (ordered.length === 0) return 'По расписанию';
  const indices = ordered.map((d) => WEEKDAYS.indexOf(d));
  const isContiguous = indices.every((val, i) => i === 0 || val === indices[i - 1] + 1);
  if (isContiguous && indices.length >= 3) {
    return `${ordered[0]}–${ordered[ordered.length - 1]}`;
  }
  return ordered.join(', ');
}

const EMPTY_ITEM_FORM = {
  id: null,
  name: '',
  category: '',
  price: '',
  weight_or_volume: '',
  description: '',
  is_active: true,
  image_url: '',
  imageFile: null,
};

export function ManagePage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [tab, setTab] = useState('menu'); // menu | categories | cafes
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [cafes, setCafes] = useState([]);
  const [selectedCafeId, setSelectedCafeId] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'ok'|'err', text }

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [itemPreview, setItemPreview] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [optionsItem, setOptionsItem] = useState(null);
  const [excelBusy, setExcelBusy] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newCatOrder, setNewCatOrder] = useState('1');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editingCatDraft, setEditingCatDraft] = useState({ name: '', order: 0 });

  const [cafeDrafts, setCafeDrafts] = useState({});
  const [savingCafeId, setSavingCafeId] = useState(null);

  const showToast = useCallback((text, type = 'ok') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    const token = getStaffToken();
    if (!token) {
      navigate('/staff', { replace: true });
      return;
    }
    api
      .staffMe()
      .then((me) => {
        setUser(me);
      })
      .catch(() => {
        setStaffToken('');
        navigate('/staff', { replace: true });
      })
      .finally(() => setAuthChecking(false));
  }, [navigate]);

  const isSuperUser = Boolean(user?.is_superuser);
  const assignedCafe = user?.assigned_cafe || null;

  const loadAll = useCallback(
    async (overrideCafeId) => {
      setLoading(true);
      try {
        const [catsData, cafesData] = await Promise.all([
          api.getManageCategories(),
          api.getManageCafes(),
        ]);
        const activeCafeId =
          overrideCafeId ||
          assignedCafe?.id ||
          selectedCafeId ||
          cafesData[0]?.id ||
          null;

        const itemsData = await api.getManageItems(activeCafeId);

        setCategories(catsData);
        setCafes(cafesData);
        setSelectedCafeId(activeCafeId);
        setItems(itemsData);
        const drafts = {};
        cafesData.forEach((cafe) => {
          drafts[cafe.id] = { ...cafe };
        });
        setCafeDrafts(drafts);
        setNewCatOrder(String((catsData.length || 0) + 1));
      } catch (err) {
        showToast(err.message || 'Не удалось загрузить данные', 'err');
      } finally {
        setLoading(false);
      }
    },
    [assignedCafe?.id, selectedCafeId, showToast],
  );

  useEffect(() => {
    if (user) loadAll();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectManageCafe = async (cafeId) => {
    setSelectedCafeId(cafeId);
    setCategoryFilter('all');
    try {
      const itemsData = await api.getManageItems(cafeId);
      setItems(itemsData);
    } catch (err) {
      showToast(err.message || 'Не удалось загрузить меню точки', 'err');
    }
  };

  const handleExportExcel = async () => {
    const targetCafeId = assignedCafe?.id || selectedCafeId;
    if (!targetCafeId) return;
    setExcelBusy(true);
    try {
      await api.exportMenuExcel(targetCafeId);
      showToast('Excel выгружен');
    } catch (err) {
      showToast(err.message || 'Ошибка выгрузки Excel', 'err');
    } finally {
      setExcelBusy(false);
    }
  };

  const handleImportExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetCafeId = assignedCafe?.id || selectedCafeId;
    if (!targetCafeId) return;
    setExcelBusy(true);
    try {
      const stats = await api.importMenuExcel(targetCafeId, file);
      await loadAll(targetCafeId);
      const summary = `Готово: +${stats.created_items} новых, обн. ${stats.updated_items}, опций +${stats.created_options}/${stats.updated_options}`;
      showToast(summary);
    } catch (err) {
      showToast(err.message || 'Ошибка импорта Excel', 'err');
    } finally {
      setExcelBusy(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (categoryFilter === 'all') return items;
    return items.filter((item) => String(item.category) === String(categoryFilter));
  }, [items, categoryFilter]);

  // --- Меню / Стоп-лист ---
  const openCreateItem = () => {
    setItemForm({
      ...EMPTY_ITEM_FORM,
      category: categories[0]?.id ? String(categories[0].id) : '',
    });
    setItemPreview('');
    setItemModalOpen(true);
  };

  const openEditItem = (item) => {
    setItemForm({
      id: item.id,
      name: item.name,
      category: String(item.category),
      price: String(item.price),
      weight_or_volume: item.weight_or_volume,
      description: item.description || '',
      is_active: Boolean(item.is_active),
      image_url: item.image_url || '',
      imageFile: null,
    });
    setItemPreview(resolveMediaUrl(item.image_url));
    setItemModalOpen(true);
  };

  const handleImagePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setItemForm((prev) => ({ ...prev, imageFile: file }));
    setItemPreview(URL.createObjectURL(file));
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!itemForm.name.trim() || !itemForm.category || !itemForm.price) {
      showToast('Заполните название, категорию и цену', 'err');
      return;
    }

    setSavingItem(true);
    try {
      const fd = new FormData();
      fd.append('name', itemForm.name.trim());
      fd.append('category', String(itemForm.category));
      if (!itemForm.id && (assignedCafe?.id || selectedCafeId)) {
        fd.append('cafe', String(assignedCafe?.id || selectedCafeId));
      }
      fd.append('price', String(itemForm.price).replace(',', '.'));
      fd.append('weight_or_volume', itemForm.weight_or_volume.trim() || '100 г');
      fd.append('description', itemForm.description.trim());
      fd.append('is_active', itemForm.is_active ? 'true' : 'false');
      if (itemForm.imageFile) {
        fd.append('image', itemForm.imageFile);
      }

      if (itemForm.id) {
        const updated = await api.updateMenuItem(itemForm.id, fd);
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        showToast('Позиция обновлена');
      } else {
        const created = await api.createMenuItem(fd);
        setItems((prev) => [...prev, created]);
        showToast('Блюдо добавлено в меню');
      }
      setItemModalOpen(false);
    } catch (err) {
      showToast(err.message || 'Ошибка сохранения позиции', 'err');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Удалить «${item.name}» из меню?`)) return;
    try {
      await api.deleteMenuItem(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      showToast('Позиция удалена');
    } catch (err) {
      showToast(err.message || 'Не удалось удалить позицию', 'err');
    }
  };

  const handleToggleGlobalActive = async (item) => {
    try {
      const updated = await api.updateMenuItem(item.id, { is_active: !item.is_active });
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      showToast(updated.is_active ? 'Позиция снова видна в меню' : 'Позиция скрыта из меню');
    } catch (err) {
      showToast(err.message || 'Ошибка обновления', 'err');
    }
  };

  const handleToggleStop = async (item, cafeId) => {
    const isCurrentlyStopped = (item.stopped_cafe_ids || []).includes(cafeId);
    try {
      const res = await api.toggleStopList(cafeId, item.id, !isCurrentlyStopped);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, stopped_cafe_ids: res.stopped_cafe_ids } : it,
        ),
      );
      showToast(!isCurrentlyStopped ? 'Добавлено в стоп-лист' : 'Возвращено в наличие');
    } catch (err) {
      showToast(err.message || 'Ошибка стоп-листа', 'err');
    }
  };

  // --- Категории ---
  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      const created = await api.createCategory({
        name: newCatName.trim(),
        order: Number(newCatOrder) || 0,
      });
      setCategories((prev) => [...prev, created].sort((a, b) => a.order - b.order || a.id - b.id));
      setNewCatName('');
      setNewCatOrder(String(categories.length + 2));
      showToast('Категория создана');
    } catch (err) {
      showToast(err.message || 'Ошибка создания категории', 'err');
    }
  };

  const handleSaveCategory = async (catId) => {
    try {
      const updated = await api.updateCategory(catId, {
        name: editingCatDraft.name.trim(),
        order: Number(editingCatDraft.order) || 0,
      });
      setCategories((prev) =>
        prev
          .map((c) => (c.id === catId ? updated : c))
          .sort((a, b) => a.order - b.order || a.id - b.id),
      );
      setEditingCatId(null);
      showToast('Категория обновлена');
    } catch (err) {
      showToast(err.message || 'Ошибка обновления категории', 'err');
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (!window.confirm(`Удалить категорию «${cat.name}»?`)) return;
    try {
      await api.deleteCategory(cat.id);
      setCategories((prev) => prev.filter((c) => c.id !== cat.id));
      showToast('Категория удалена');
    } catch (err) {
      showToast(err.message || 'Нельзя удалить непустую категорию', 'err');
    }
  };

  // --- Кофейни ---
  const updateCafeField = (cafeId, field, value) => {
    setCafeDrafts((prev) => ({
      ...prev,
      [cafeId]: {
        ...(prev[cafeId] || {}),
        [field]: value,
      },
    }));
  };

  const handleSaveCafe = async (cafeId) => {
    const draft = cafeDrafts[cafeId];
    if (!draft) return;
    setSavingCafeId(cafeId);
    try {
      const updated = await api.updateManageCafe(cafeId, {
        name: draft.name,
        address: draft.address,
        concept_subtitle: draft.concept_subtitle,
        working_days: draft.working_days || 'Ежедневно',
        working_hours: draft.working_hours,
        phone: draft.phone,
        tables_count: Number(draft.tables_count) || 1,
        wifi_name: draft.wifi_name,
        wifi_password: draft.wifi_password,
        map_link: draft.map_link,
        review_link: draft.review_link,
        telegram_bot_token: draft.telegram_bot_token,
        telegram_chat_id: draft.telegram_chat_id,
      });
      setCafes((prev) => prev.map((c) => (c.id === cafeId ? updated : c)));
      setCafeDrafts((prev) => ({ ...prev, [cafeId]: { ...updated } }));
      showToast('Настройки кофейни сохранены');
    } catch (err) {
      showToast(err.message || 'Ошибка сохранения кофейни', 'err');
    } finally {
      setSavingCafeId(null);
    }
  };

  if (authChecking || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F2EF] text-sm font-semibold text-[#625F59]">
        Проверка доступа...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F2EF] text-[#1F1F1E]">
      {/* Тост-уведомление */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 animate-pop-in">
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold text-white shadow-float ${
              toast.type === 'err' ? 'bg-red-600' : 'bg-[#1E633A]'
            }`}
          >
            <Check className="h-4 w-4" />
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Верхняя строка */}
      <div className="border-b border-[#96918A]/25 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex items-center gap-2.5">
            <Link
              to="/staff"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-[#96918A]/35 bg-[#FAF6F0] text-[#1F1F1E] sm:h-10 sm:w-10"
              title="Назад к заказам"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-base font-extrabold leading-tight text-[#3E2B45] sm:text-lg">
                {assignedCafe ? `Управление • ${CAFE_BADGE[assignedCafe.theme_slug]?.label || assignedCafe.name}` : 'Управление Арией'}
              </h1>
              <p className="hidden text-xs font-medium text-[#625F59] sm:block">
                {isSuperUser
                  ? 'Меню, стоп-листы по точкам, категории и настройки кофеен'
                  : 'Стоп-лист своей точки, позиции меню и опции напитков'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tab === 'menu' && (
              <button
                type="button"
                onClick={openCreateItem}
                className="btn-press flex h-9 items-center gap-1.5 rounded-xl bg-[#1E633A] px-3 text-xs font-bold text-white hover:bg-[#174F2E] sm:h-10 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>Добавить</span>
              </button>
            )}
            {isSuperUser && (
              <a
                href="/admin/"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden h-10 items-center rounded-xl border border-[#96918A]/35 bg-white px-3 text-xs font-semibold text-[#625F59] hover:text-[#1F1F1E] sm:inline-flex"
              >
                Django Admin
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Липкие вкладки (категории и настройки кофеен только для суперадмина) */}
      {isSuperUser && (
        <header className="sticky top-0 z-30 border-b border-[#96918A]/30 bg-white/95 backdrop-blur-md">
          <div className="no-scrollbar mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-3 py-2 sm:px-6">
            {[
              { id: 'menu', label: 'Меню', fullLabel: 'Меню и стоп-лист', icon: Utensils },
              { id: 'categories', label: 'Категории', fullLabel: 'Категории', icon: FolderOpen },
              { id: 'cafes', label: 'Кофейни', fullLabel: 'Кофейни', icon: Store },
            ].map((entry) => {
              const Icon = entry.icon;
              const active = tab === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setTab(entry.id)}
                  className={`btn-press flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap sm:h-10 sm:px-4 sm:text-sm ${
                    active
                      ? 'bg-[#3E2B45] text-white'
                      : 'bg-[#FAF6F0] text-[#5A635C] hover:text-[#1F1F1E]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="sm:hidden">{entry.label}</span>
                  <span className="hidden sm:inline">{entry.fullLabel}</span>
                </button>
              );
            })}
          </div>
        </header>
      )}

      <main className="mx-auto min-h-[calc(100vh-140px)] max-w-6xl px-3 py-4 sm:px-6">
        {loading && (
          <div className="py-12 text-center text-sm font-semibold text-[#625F59]">
            Загружаем данные...
          </div>
        )}

        {/* Вкладка 1: Меню и стоп-листы */}
        {!loading && tab === 'menu' && (
          <div className="space-y-4">
            {/* Переключатель точки + Excel экспорт/импорт */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {isSuperUser && cafes.length > 1 ? (
                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#96918A]/30 bg-white p-1.5 shadow-card sm:inline-grid sm:w-auto">
                  {cafes.map((cafe) => {
                    const badge = CAFE_BADGE[cafe.theme_slug] || CAFE_BADGE.classic;
                    const active = selectedCafeId === cafe.id;
                    return (
                      <button
                        key={cafe.id}
                        type="button"
                        onClick={() => handleSelectManageCafe(cafe.id)}
                        className={`btn-press flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold ${
                          active ? 'text-white shadow-sm' : 'text-[#1F1F1E] hover:bg-[#FAF6F0]'
                        }`}
                        style={active ? { backgroundColor: badge.bar } : undefined}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: active ? '#FFFFFF' : badge.bar }}
                        />
                        <span>{badge.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={excelBusy}
                  onClick={handleExportExcel}
                  className="btn-press flex h-10 items-center gap-1.5 rounded-xl border border-[#96918A]/40 bg-white px-3 text-xs font-bold text-[#1F1F1E] hover:bg-[#FAF6F0] disabled:opacity-60"
                >
                  <Download className="h-4 w-4 text-[#1E633A]" />
                  <span>Скачать Excel</span>
                </button>
                <label
                  className={`btn-press flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[#1E633A]/35 bg-[#1E633A]/10 px-3 text-xs font-bold text-[#1E633A] hover:bg-[#1E633A]/15 ${
                    excelBusy ? 'pointer-events-none opacity-60' : ''
                  }`}
                >
                  <Upload className="h-4 w-4" />
                  <span>Загрузить Excel</span>
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handleImportExcel}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`btn-press h-8 shrink-0 rounded-lg px-3 text-xs font-bold ${
                  categoryFilter === 'all'
                    ? 'bg-[#1F1F1E] text-white'
                    : 'border border-[#96918A]/35 bg-white text-[#1F1F1E]'
                }`}
              >
                Все ({items.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(String(cat.id))}
                  className={`btn-press h-8 shrink-0 rounded-lg px-3 text-xs font-bold ${
                    String(categoryFilter) === String(cat.id)
                      ? 'bg-[#1F1F1E] text-white'
                      : 'border border-[#96918A]/35 bg-white text-[#1F1F1E]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visibleItems.map((item) => (
                <article
                  key={item.id}
                  className={`flex flex-col gap-3 rounded-2xl border bg-white p-3 shadow-card sm:p-4 ${
                    item.is_active ? 'border-[#96918A]/35' : 'border-dashed border-gray-300 opacity-70'
                  }`}
                >
                  <div className="flex gap-3">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#FAF6F0]">
                      {item.image_url ? (
                        <img
                          src={resolveMediaUrl(item.image_url)}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#96918A]">
                          <Coffee className="h-6 w-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7C633E]">
                            {item.category_name}
                          </div>
                          <h3 className="truncate text-base font-bold text-[#1F1F1E]">
                            {item.name}
                          </h3>
                        </div>
                        <span className="shrink-0 text-base font-extrabold text-[#3E2B45]">
                          {formatPrice(item.price)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-[#625F59]">
                        {item.weight_or_volume}
                      </div>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-[#625F59]">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Одна ровная строка: стоп-лист своей точки + иконки действий */}
                  <div className="flex items-center justify-between gap-2 border-t border-[#96918A]/20 pt-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {cafes
                        .filter((cafe) => cafe.id === (item.cafe || selectedCafeId || assignedCafe?.id))
                        .map((cafe) => {
                        const badge = CAFE_BADGE[cafe.theme_slug] || CAFE_BADGE.classic;
                        const stopped = (item.stopped_cafe_ids || []).includes(cafe.id);
                        return (
                          <button
                            key={cafe.id}
                            type="button"
                            onClick={() => handleToggleStop(item, cafe.id)}
                            title={
                              stopped
                                ? `${badge.label}: в стоп-листе (нажмите, чтобы вернуть)`
                                : `${badge.label}: в наличии (нажмите, чтобы поставить в стоп)`
                            }
                            className="btn-press flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold whitespace-nowrap"
                            style={
                              stopped
                                ? {
                                    backgroundColor: '#DC2626',
                                    color: '#FFFFFF',
                                    border: '1px solid #B91C1C',
                                    boxShadow: '0 2px 6px rgba(220, 38, 38, 0.35)',
                                  }
                                : {
                                    backgroundColor: badge.bg,
                                    color: badge.text,
                                    border: `1px solid ${badge.bar}45`,
                                  }
                            }
                          >
                            {stopped ? (
                              <Ban className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                            ) : (
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: badge.bar }}
                              />
                            )}
                            <span>{badge.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setOptionsItem(item)}
                        aria-label="Опции блюда"
                        title="Опции (объём, сироп, молоко)"
                        className="btn-press relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#7C633E]/35 bg-[#FAF6F0] text-[#3E2B45]"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                        {(item.option_groups?.length || 0) > 0 && (
                          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#3E2B45] px-1 text-[9px] font-extrabold text-white">
                            {item.option_groups.length}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleGlobalActive(item)}
                        aria-label={item.is_active ? 'Скрыть из меню' : 'Показать в меню'}
                        title={item.is_active ? 'Видно в меню (нажмите, чтобы скрыть)' : 'Скрыто (нажмите, чтобы показать)'}
                        className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-[#96918A]/35 bg-[#FAF6F0] text-[#1F1F1E]"
                      >
                        {item.is_active ? (
                          <Eye className="h-4 w-4" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-[#96918A]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        aria-label="Изменить позицию"
                        title="Изменить"
                        className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E633A] text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        aria-label="Удалить позицию"
                        title="Удалить"
                        className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Вкладка 2: Категории */}
        {!loading && isSuperUser && tab === 'categories' && (
          <div className="mx-auto max-w-2xl space-y-4">
            <form
              onSubmit={handleCreateCategory}
              className="flex flex-wrap items-end gap-2 rounded-2xl border border-[#96918A]/35 bg-white p-4 shadow-card"
            >
              <div className="min-w-[180px] flex-1">
                <label className="mb-1 block text-xs font-semibold text-[#625F59]">
                  Новая категория
                </label>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Например, Выпечка"
                  className="h-10 w-full rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] px-3 text-sm outline-none focus:border-[#1E633A]"
                />
              </div>
              <div className="w-20">
                <label className="mb-1 block text-xs font-semibold text-[#625F59]">Порядок</label>
                <input
                  type="number"
                  value={newCatOrder}
                  onChange={(e) => setNewCatOrder(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] px-2.5 text-center text-sm font-bold outline-none focus:border-[#1E633A]"
                />
              </div>
              <button
                type="submit"
                className="btn-press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E633A] px-4 text-sm font-bold text-white sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                <span>Добавить</span>
              </button>
            </form>

            <div className="space-y-2">
              {categories.map((cat) => {
                const isEditing = editingCatId === cat.id;
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[#96918A]/35 bg-white p-3 shadow-card sm:p-3.5"
                  >
                    {isEditing ? (
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <input
                          type="number"
                          value={editingCatDraft.order}
                          onChange={(e) =>
                            setEditingCatDraft((prev) => ({ ...prev, order: e.target.value }))
                          }
                          className="h-9 w-14 shrink-0 rounded-lg border border-[#96918A]/45 bg-[#FAF6F0] px-2 text-center text-sm font-bold"
                        />
                        <input
                          type="text"
                          value={editingCatDraft.name}
                          onChange={(e) =>
                            setEditingCatDraft((prev) => ({ ...prev, name: e.target.value }))
                          }
                          className="h-9 min-w-0 flex-1 rounded-lg border border-[#96918A]/45 bg-[#FAF6F0] px-3 text-sm font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategory(cat.id)}
                          aria-label="Сохранить категорию"
                          className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1E633A] text-white"
                        >
                          <Save className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatId(null)}
                          aria-label="Отменить"
                          className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F4F2EF] text-[#625F59]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FAF6F0] text-xs font-extrabold text-[#3E2B45]">
                            {cat.order}
                          </span>
                          <span className="truncate text-sm font-bold text-[#1F1F1E]">{cat.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatDraft({ name: cat.name, order: cat.order });
                            }}
                            aria-label="Изменить категорию"
                            title="Изменить"
                            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E633A] text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            aria-label="Удалить категорию"
                            title="Удалить"
                            className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Вкладка 3: Кофейни */}
        {!loading && isSuperUser && tab === 'cafes' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {cafes.map((cafe) => {
              const badge = CAFE_BADGE[cafe.theme_slug] || CAFE_BADGE.classic;
              const draft = cafeDrafts[cafe.id] || cafe;
              const saving = savingCafeId === cafe.id;
              return (
                <section
                  key={cafe.id}
                  className="overflow-hidden rounded-3xl border border-[#96918A]/35 bg-white shadow-card"
                >
                  <div
                    className="flex items-center justify-between px-5 py-3.5 text-white"
                    style={{ backgroundColor: badge.bar }}
                  >
                    <div>
                      <h2 className="text-lg font-extrabold">{cafe.name}</h2>
                      <p className="text-xs text-white/85">{cafe.address}</p>
                    </div>
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
                      #{cafe.id}
                    </span>
                  </div>

                  <div className="space-y-3 p-4 sm:p-5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        label="Название"
                        value={draft.name || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'name', v)}
                      />
                      <Field
                        label="Подзаголовок"
                        value={draft.concept_subtitle || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'concept_subtitle', v)}
                      />
                      <Field
                        label="График работы (часы)"
                        value={draft.working_hours || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'working_hours', v)}
                      />
                      <Field
                        label="Телефон"
                        value={draft.phone || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'phone', v)}
                      />
                    </div>

                    {/* Выбор дней недели работы заведения */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#625F59]">Дни работы</label>
                        <span className="text-xs font-bold text-[#3E2B45]">
                          {draft.working_days || 'Ежедневно'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAYS.map((day) => {
                          const selectedDays = parseWorkingDays(draft.working_days);
                          const active = selectedDays.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => {
                                const nextDays = active
                                  ? selectedDays.filter((d) => d !== day)
                                  : [...selectedDays, day];
                                updateCafeField(cafe.id, 'working_days', formatWorkingDays(nextDays));
                              }}
                              className="btn-press flex h-9 min-w-[40px] items-center justify-center rounded-xl px-2.5 text-xs font-bold"
                              style={
                                active
                                  ? { backgroundColor: badge.bar, color: '#FFFFFF' }
                                  : {
                                      backgroundColor: '#FAF6F0',
                                      color: '#625F59',
                                      border: '1px solid rgba(150, 145, 138, 0.4)',
                                    }
                              }
                            >
                              {day}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => updateCafeField(cafe.id, 'working_days', 'Ежедневно')}
                          className="btn-press flex h-9 items-center justify-center rounded-xl border border-[#96918A]/40 bg-white px-3 text-xs font-semibold text-[#3E2B45]"
                        >
                          Все дни
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        label="Количество столов"
                        type="number"
                        value={draft.tables_count ?? ''}
                        onChange={(v) => updateCafeField(cafe.id, 'tables_count', v)}
                      />
                      <Field
                        label="Telegram Chat ID"
                        value={draft.telegram_chat_id || ''}
                        placeholder="-1001234567890"
                        onChange={(v) => updateCafeField(cafe.id, 'telegram_chat_id', v)}
                      />
                      <Field
                        label="Сеть Wi-Fi"
                        value={draft.wifi_name || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'wifi_name', v)}
                      />
                      <Field
                        label="Пароль Wi-Fi"
                        value={draft.wifi_password || ''}
                        onChange={(v) => updateCafeField(cafe.id, 'wifi_password', v)}
                      />
                    </div>

                    <Field
                      label="Адрес"
                      value={draft.address || ''}
                      onChange={(v) => updateCafeField(cafe.id, 'address', v)}
                    />
                    <Field
                      label="Telegram Bot Token"
                      value={draft.telegram_bot_token || ''}
                      placeholder="123456789:AAH..."
                      onChange={(v) => updateCafeField(cafe.id, 'telegram_bot_token', v)}
                    />
                    <Field
                      label="Ссылка на карты"
                      value={draft.map_link || ''}
                      onChange={(v) => updateCafeField(cafe.id, 'map_link', v)}
                    />
                    <Field
                      label="Ссылка на отзывы"
                      value={draft.review_link || ''}
                      onChange={(v) => updateCafeField(cafe.id, 'review_link', v)}
                    />

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveCafe(cafe.id)}
                      className="btn-press flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white disabled:opacity-60"
                      style={{ backgroundColor: badge.bar }}
                    >
                      <Save className="h-4 w-4" />
                      <span>{saving ? 'Сохраняем...' : 'Сохранить изменения'}</span>
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Модалка редактора опций (объём, сироп, молоко) */}
      <OptionsEditorModal
        item={optionsItem}
        onClose={() => setOptionsItem(null)}
        showToast={showToast}
        onItemUpdated={(updatedItem) => {
          setOptionsItem(updatedItem);
          setItems((prev) => prev.map((it) => (it.id === updatedItem.id ? updatedItem : it)));
        }}
      />

      {/* Модалка добавления / редактирования блюда */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setItemModalOpen(false)}
          />
          <form
            onSubmit={handleSaveItem}
            className="relative z-10 flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-white shadow-sheet animate-sheet-up sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[#96918A]/25 px-5 py-3.5">
              <h2 className="text-lg font-extrabold text-[#3E2B45]">
                {itemForm.id ? 'Редактировать блюдо' : 'Новое блюдо'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="btn-press flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F2EF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
              {/* Загрузка фото */}
              <div className="flex items-center gap-4">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#96918A]/35 bg-[#FAF6F0]">
                  {itemPreview ? (
                    <img src={itemPreview} alt="preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#96918A]">
                      <ImagePlus className="h-7 w-7" />
                    </div>
                  )}
                </div>
                <div>
                  <label className="btn-press inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] px-4 text-sm font-semibold text-[#1F1F1E]">
                    <ImagePlus className="h-4 w-4 text-[#1E633A]" />
                    <span>{itemPreview ? 'Заменить фото' : 'Загрузить фото'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImagePick}
                      className="hidden"
                    />
                  </label>
                  <p className="mt-1.5 text-xs text-[#625F59]">Лучше всего квадратное фото (1:1).</p>
                </div>
              </div>

              <Field
                label="Название *"
                value={itemForm.name}
                placeholder="Например, Наполеон"
                onChange={(v) => setItemForm((prev) => ({ ...prev, name: v }))}
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#625F59]">
                    Категория *
                  </label>
                  <select
                    value={itemForm.category}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="h-10 w-full rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] px-3 text-sm font-semibold outline-none focus:border-[#1E633A]"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Field
                  label="Цена (₽) *"
                  type="number"
                  value={itemForm.price}
                  placeholder="290"
                  onChange={(v) => setItemForm((prev) => ({ ...prev, price: v }))}
                />
              </div>

              <Field
                label="Выход (г/мл)"
                value={itemForm.weight_or_volume}
                placeholder="140 г"
                onChange={(v) => setItemForm((prev) => ({ ...prev, weight_or_volume: v }))}
              />

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#625F59]">
                  Состав / описание
                </label>
                <textarea
                  rows={3}
                  value={itemForm.description}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Слоёное тесто, заварной крем..."
                  className="w-full resize-none rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] p-3 text-sm outline-none focus:border-[#1E633A]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-[#1F1F1E]">
                <input
                  type="checkbox"
                  checked={itemForm.is_active}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  className="h-4 w-4 accent-[#1E633A]"
                />
                <span>Показывать в меню этой кофейни</span>
              </label>
            </div>

            <div className="safe-pb border-t border-[#96918A]/25 px-5 pt-3">
              <button
                type="submit"
                disabled={savingItem}
                className="btn-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1E633A] text-base font-bold text-white disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingItem ? 'Сохраняем...' : itemForm.id ? 'Сохранить' : 'Добавить блюдо'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, type = 'text', placeholder = '' }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-[#625F59]">{label}</label>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-xl border border-[#96918A]/40 bg-[#FAF6F0] px-3 text-sm outline-none transition focus:border-[#1E633A]"
      />
    </div>
  );
}
