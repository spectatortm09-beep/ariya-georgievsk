import { useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Star,
  Wifi,
} from 'lucide-react';
import { api } from '../api/client';
import { BottomSheet } from './BottomSheet';

export function MenuQuickActions({ cafe, lockedTable }) {
  const [activeSheet, setActiveSheet] = useState(null); // 'waiter' | 'wifi' | 'review' | null
  const [copied, setCopied] = useState(false);

  const [selectedTable, setSelectedTable] = useState(lockedTable || 1);
  const [note, setNote] = useState('');
  const [calling, setCalling] = useState(false);
  const [callError, setCallError] = useState('');
  const [callSuccess, setCallSuccess] = useState(false);

  if (!cafe) return null;

  const tablesCount = cafe.tables_count || 8;
  const wifiName = cafe.wifi_name || 'Ariya_Guest';
  const wifiPassword = cafe.wifi_password || '';
  const reviewUrl = cafe.review_link || cafe.map_link || '';

  const openWaiterSheet = () => {
    setCallError('');
    setCallSuccess(false);
    setSelectedTable(lockedTable || 1);
    setNote('');
    setActiveSheet('waiter');
  };

  const openWifiSheet = () => {
    setCopied(false);
    setActiveSheet('wifi');
  };

  const openReviewSheet = () => {
    setActiveSheet('review');
  };

  const handleCopyPassword = async () => {
    if (!wifiPassword) return;
    try {
      await navigator.clipboard.writeText(wifiPassword);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback для старых браузеров / http без https
      const textarea = document.createElement('textarea');
      textarea.value = wifiPassword;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleCallWaiter = async () => {
    setCalling(true);
    setCallError('');
    try {
      await api.callWaiter({
        cafe_id: cafe.id,
        table_number: lockedTable || Number(selectedTable),
        note: note.trim(),
      });
      setCallSuccess(true);
    } catch (err) {
      setCallError(err.message || 'Не удалось отправить вызов. Попробуйте ещё раз.');
    } finally {
      setCalling(false);
    }
  };

  return (
    <>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={openWaiterSheet}
          className="btn-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-2 text-center hover:brightness-95"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <BellRing className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
          <span className="text-[11px] font-semibold leading-tight">Официант</span>
        </button>

        <button
          type="button"
          onClick={openWifiSheet}
          className="btn-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-2 text-center hover:brightness-95"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <Wifi className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
          <span className="text-[11px] font-semibold leading-tight">Wi-Fi</span>
        </button>

        <button
          type="button"
          onClick={openReviewSheet}
          className="btn-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-2 text-center hover:brightness-95"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <Star className="h-4 w-4" style={{ color: 'var(--accent-secondary)' }} />
          <span className="text-[11px] font-semibold leading-tight">Отзыв</span>
        </button>
      </div>

      {/* Bottom Sheet: Позвать официанта */}
      <BottomSheet
        isOpen={activeSheet === 'waiter'}
        onClose={() => setActiveSheet(null)}
        title="Позвать официанта"
        footer={
          callSuccess ? (
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="btn-press flex h-12 w-full items-center justify-center rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Отлично, жду
            </button>
          ) : (
            <div className="space-y-2.5">
              {callError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{callError}</span>
                </div>
              )}
              <button
                type="button"
                onClick={handleCallWaiter}
                disabled={calling}
                className="btn-press-soft flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                <BellRing className="h-4 w-4" />
                <span>{calling ? 'Зовём...' : `Позвать к столу №${lockedTable || selectedTable}`}</span>
              </button>
            </div>
          )
        }
      >
        {callSuccess ? (
          <div className="flex flex-col items-center py-6 text-center animate-pop-in">
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="mt-4 text-xl font-bold" style={{ color: 'var(--text-heading)' }}>
              Официант уже идёт!
            </h3>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Стол №{lockedTable || selectedTable} — скоро подойдём к вам.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {lockedTable ? (
              <div
                className="rounded-2xl p-3.5 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-heading)',
                }}
              >
                Стол №{lockedTable} • {cafe.name}
              </div>
            ) : (
              <div>
                <div className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  За каким вы столом? (1–{tablesCount})
                </div>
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
                            ? { backgroundColor: 'var(--accent-primary)', color: '#ffffff' }
                            : {
                                backgroundColor: 'var(--bg-subtle)',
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
            )}

            <div>
              <label
                htmlFor="waiter-note"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Причина (по желанию)
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {['Счёт, пожалуйста', 'Нужны салфетки', 'Есть вопрос по меню'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setNote(preset)}
                    className="btn-press h-9 rounded-full px-3 text-xs font-semibold"
                    style={
                      note === preset
                        ? { backgroundColor: 'var(--accent-primary)', color: '#ffffff' }
                        : {
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                          }
                    }
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                id="waiter-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Например: принесите стакан воды"
                className="h-11 w-full rounded-xl px-3.5 text-sm outline-none"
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

      {/* Bottom Sheet: Пароль от Wi-Fi */}
      <BottomSheet
        isOpen={activeSheet === 'wifi'}
        onClose={() => setActiveSheet(null)}
        title="Гостевой Wi-Fi"
        footer={
          wifiPassword ? (
            <button
              type="button"
              onClick={handleCopyPassword}
              className="btn-press-soft flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Пароль скопирован!' : 'Скопировать пароль'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="btn-press flex h-12 w-full items-center justify-center rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Понятно
            </button>
          )
        }
      >
        <div className="space-y-3 py-2 text-center">
          <div
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--badge-bg)', color: 'var(--accent-primary)' }}
          >
            <Wifi className="h-7 w-7" />
          </div>

          <div
            className="rounded-2xl p-4 text-left"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Сеть
            </div>
            <div className="mt-0.5 text-lg font-bold" style={{ color: 'var(--text-heading)' }}>
              {wifiName}
            </div>

            <div className="mt-3 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Пароль
            </div>
            <div
              className="mt-0.5 select-all text-2xl font-extrabold tracking-wide"
              style={{ color: 'var(--accent-primary)' }}
            >
              {wifiPassword || 'Без пароля'}
            </div>
          </div>

          <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Можно поменять в админке для каждой точки отдельно.
          </p>
        </div>
      </BottomSheet>

      {/* Bottom Sheet: Оставить отзыв */}
      <BottomSheet
        isOpen={activeSheet === 'review'}
        onClose={() => setActiveSheet(null)}
        title="Оставить отзыв"
        footer={
          reviewUrl ? (
            <a
              href={reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setActiveSheet(null)}
              className="btn-press-soft flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              <span>Перейти к отзывам</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSheet(null)}
              className="btn-press flex h-12 w-full items-center justify-center rounded-2xl text-sm font-bold text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Закрыть
            </button>
          )
        }
      >
        <div className="space-y-3 py-3 text-center">
          <div className="flex justify-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className="h-8 w-8 fill-amber-400 text-amber-400"
              />
            ))}
          </div>
          <h3 className="text-xl font-bold" style={{ color: 'var(--text-heading)' }}>
            Понравилось у нас?
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Пара тёплых слов в Яндекс Картах очень помогает «Арии» становиться ещё лучше.
          </p>
        </div>
      </BottomSheet>
    </>
  );
}
