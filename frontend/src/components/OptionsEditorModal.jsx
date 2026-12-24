import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { formatPrice } from '../utils/format';

export function OptionsEditorModal({ item, onClose, onItemUpdated, showToast }) {
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState('single');
  const [newGroupRequired, setNewGroupRequired] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const [optionDrafts, setOptionDrafts] = useState({}); // groupId -> { name, price_delta, is_default }

  if (!item) return null;
  const groups = item.option_groups || [];

  const updateGroupsOnItem = (nextGroups) => {
    onItemUpdated({ ...item, option_groups: nextGroups });
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    try {
      const created = await api.createOptionGroup(item.id, {
        name: newGroupName.trim(),
        selection_type: newGroupType,
        is_required: newGroupRequired,
      });
      updateGroupsOnItem([...groups, { ...created, options: created.options || [] }]);
      setNewGroupName('');
      setNewGroupRequired(false);
      showToast('Группа опций добавлена');
    } catch (err) {
      showToast(err.message || 'Ошибка создания группы', 'err');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleToggleGroupRequired = async (group) => {
    try {
      const updated = await api.updateOptionGroup(group.id, {
        is_required: !group.is_required,
      });
      updateGroupsOnItem(groups.map((g) => (g.id === group.id ? updated : g)));
    } catch (err) {
      showToast(err.message || 'Ошибка обновления группы', 'err');
    }
  };

  const handleDeleteGroup = async (group) => {
    if (!window.confirm(`Удалить группу «${group.name}» со всеми опциями?`)) return;
    try {
      await api.deleteOptionGroup(group.id);
      updateGroupsOnItem(groups.filter((g) => g.id !== group.id));
      showToast('Группа удалена');
    } catch (err) {
      showToast(err.message || 'Ошибка удаления группы', 'err');
    }
  };

  const getDraft = (groupId) =>
    optionDrafts[groupId] || { name: '', price_delta: '0', is_default: false };

  const setDraftField = (groupId, field, value) => {
    setOptionDrafts((prev) => ({
      ...prev,
      [groupId]: { ...getDraft(groupId), [field]: value },
    }));
  };

  const handleAddOption = async (group) => {
    const draft = getDraft(group.id);
    if (!draft.name.trim()) return;
    try {
      const created = await api.createOption(group.id, {
        name: draft.name.trim(),
        price_delta: Number(String(draft.price_delta).replace(',', '.')) || 0,
        is_default: draft.is_default,
      });
      const nextGroups = groups.map((g) => {
        if (g.id !== group.id) return g;
        let existing = g.options || [];
        if (created.is_default && g.selection_type === 'single') {
          existing = existing.map((o) => ({ ...o, is_default: false }));
        }
        return { ...g, options: [...existing, created] };
      });
      updateGroupsOnItem(nextGroups);
      setOptionDrafts((prev) => ({
        ...prev,
        [group.id]: { name: '', price_delta: '0', is_default: false },
      }));
      showToast('Опция добавлена');
    } catch (err) {
      showToast(err.message || 'Ошибка добавления опции', 'err');
    }
  };

  const handleToggleOptionDefault = async (group, option) => {
    try {
      const updated = await api.updateOption(option.id, { is_default: !option.is_default });
      const nextGroups = groups.map((g) => {
        if (g.id !== group.id) return g;
        return {
          ...g,
          options: (g.options || []).map((o) => {
            if (o.id === option.id) return updated;
            if (updated.is_default && g.selection_type === 'single') {
              return { ...o, is_default: false };
            }
            return o;
          }),
        };
      });
      updateGroupsOnItem(nextGroups);
    } catch (err) {
      showToast(err.message || 'Ошибка обновления опции', 'err');
    }
  };

  const handleDeleteOption = async (group, option) => {
    try {
      await api.deleteOption(option.id);
      updateGroupsOnItem(
        groups.map((g) =>
          g.id === group.id
            ? { ...g, options: (g.options || []).filter((o) => o.id !== option.id) }
            : g,
        ),
      );
      showToast('Опция удалена');
    } catch (err) {
      showToast(err.message || 'Ошибка удаления опции', 'err');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-[28px] bg-white shadow-sheet animate-sheet-up sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#96918A]/25 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-[#3E2B45]">
              Опции: {item.name}
            </h2>
            <p className="text-xs font-medium text-[#625F59]">
              Объём, сиропы, молоко и любые добавки
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F4F2EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Создание новой группы */}
          <form
            onSubmit={handleCreateGroup}
            className="space-y-2.5 rounded-2xl border border-[#96918A]/35 bg-[#FAF6F0] p-3.5"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-[#7C633E]">
              Новая группа опций
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Например: Объём, Сироп, Молоко"
                className="h-10 flex-1 rounded-xl border border-[#96918A]/40 bg-white px-3 text-sm outline-none focus:border-[#1E633A]"
              />
              <select
                value={newGroupType}
                onChange={(e) => setNewGroupType(e.target.value)}
                className="h-10 rounded-xl border border-[#96918A]/40 bg-white px-3 text-sm font-semibold outline-none focus:border-[#1E633A]"
              >
                <option value="single">Один вариант</option>
                <option value="multiple">Несколько</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1F1F1E]">
                <input
                  type="checkbox"
                  checked={newGroupRequired}
                  onChange={(e) => setNewGroupRequired(e.target.checked)}
                  className="h-4 w-4 accent-[#1E633A]"
                />
                <span>Обязательный выбор</span>
              </label>
              <button
                type="submit"
                disabled={creatingGroup}
                className="btn-press flex h-9 items-center gap-1 rounded-xl bg-[#1E633A] px-3.5 text-xs font-bold text-white disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>Добавить группу</span>
              </button>
            </div>
          </form>

          {/* Существующие группы */}
          {groups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#96918A]/40 py-8 text-center text-sm text-[#625F59]">
              У этого блюда пока нет опций. Добавьте группу выше (например, «Объём» или «Сироп»).
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => {
                const draft = getDraft(group.id);
                return (
                  <section
                    key={group.id}
                    className="rounded-2xl border border-[#96918A]/35 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#96918A]/20 pb-2.5">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-extrabold text-[#1F1F1E]">
                          {group.name}
                        </h3>
                        <span className="text-[11px] font-medium text-[#625F59]">
                          {group.selection_type === 'single' ? 'Один вариант' : 'Несколько вариантов'}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleGroupRequired(group)}
                          className={`btn-press h-8 rounded-lg px-2.5 text-[11px] font-bold ${
                            group.is_required
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-[#F4F2EF] text-[#625F59]'
                          }`}
                        >
                          {group.is_required ? 'Обязательно' : 'По желанию'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(group)}
                          aria-label="Удалить группу"
                          className="btn-press flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Список вариантов */}
                    <div className="mt-2.5 space-y-1.5">
                      {(group.options || []).map((opt) => (
                        <div
                          key={opt.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6F0] px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-semibold text-[#1F1F1E]">
                              {opt.name}
                            </span>
                            <span className="ml-2 text-xs font-bold text-[#1E633A]">
                              {Number(opt.price_delta) > 0
                                ? `+${formatPrice(opt.price_delta)}`
                                : '0 ₽'}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleOptionDefault(group, opt)}
                              className={`btn-press h-7 rounded-lg px-2 text-[10px] font-bold ${
                                opt.is_default
                                  ? 'bg-[#1E633A] text-white'
                                  : 'bg-white text-[#625F59] border border-[#96918A]/35'
                              }`}
                            >
                              {opt.is_default ? 'По умолч.' : 'Обычный'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOption(group, opt)}
                              aria-label="Удалить опцию"
                              className="btn-press flex h-7 w-7 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Добавление новой опции в группу */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => setDraftField(group.id, 'name', e.target.value)}
                        placeholder="Вариант (напр. 350 мл)"
                        className="h-9 min-w-[130px] flex-1 rounded-xl border border-[#96918A]/35 bg-[#F4F2EF] px-2.5 text-xs outline-none focus:border-[#1E633A]"
                      />
                      <input
                        type="number"
                        value={draft.price_delta}
                        onChange={(e) => setDraftField(group.id, 'price_delta', e.target.value)}
                        placeholder="+₽"
                        title="Доплата в рублях"
                        className="h-9 w-16 rounded-xl border border-[#96918A]/35 bg-[#F4F2EF] px-2 text-center text-xs font-bold outline-none focus:border-[#1E633A]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddOption(group)}
                        className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E633A] text-white"
                        aria-label="Добавить опцию"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <div className="safe-pb border-t border-[#96918A]/25 px-5 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="btn-press flex h-11 w-full items-center justify-center rounded-2xl bg-[#3E2B45] text-sm font-bold text-white"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
