import { useState } from 'react';
import { Bell, BellRing, CheckCircle2, PlusSquare, Share } from 'lucide-react';
import { api } from '../api/client';

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushSubscribeCard({ orderId }) {
  const [status, setStatus] = useState('idle'); // idle | loading | subscribed | denied | error
  const [errorText, setErrorText] = useState('');

  if (!orderId) return null;

  const isIos = isIosDevice();
  const isStandalone = isStandaloneMode();
  const supportsPush =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  // На iPhone в обычном браузере (не standalone) Web Push не работает — показываем подсказку
  if (isIos && !isStandalone) {
    return (
      <div
        className="mt-4 w-full rounded-2xl p-3.5 text-left text-xs leading-relaxed animate-fade-up"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--border-color)',
          color: 'var(--text-secondary)',
          '--delay': '210ms',
        }}
      >
        <div className="mb-1 flex items-center gap-1.5 font-bold" style={{ color: 'var(--text-heading)' }}>
          <Bell className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
          <span>Уведомления о готовности на iPhone</span>
        </div>
        <p>
          Чтобы получить уведомление о готовности заказа на iPhone, добавьте сайт на экран «Домой» (
          <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: 'var(--accent-primary)' }}>
            Поделиться <Share className="inline h-3 w-3" />
          </span>{' '}
          →{' '}
          <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: 'var(--accent-primary)' }}>
            На экран Домой <PlusSquare className="inline h-3 w-3" />
          </span>
          ).
        </p>
      </div>
    );
  }

  if (!supportsPush) {
    return null;
  }

  if (status === 'subscribed') {
    return (
      <div
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold animate-pop-in"
        style={{
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
          color: '#065F46',
          border: '1px solid rgba(16, 185, 129, 0.35)',
        }}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>Уведомления включены ✓</span>
      </div>
    );
  }

  const handleSubscribe = async () => {
    setStatus('loading');
    setErrorText('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus('denied');
        setErrorText('Разрешение на уведомления не выдано. Статус обновится прямо на этом экране.');
        return;
      }

      const { public_key: publicKey } = await api.getVapidPublicKey();
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      await api.subscribeOrderPush(orderId, subscription.toJSON());
      setStatus('subscribed');
    } catch (err) {
      setStatus('error');
      setErrorText(err.message || 'Не удалось включить уведомления. Статус обновится на экране.');
    }
  };

  return (
    <div className="mt-4 w-full space-y-2 animate-fade-up" style={{ '--delay': '210ms' }}>
      <button
        type="button"
        onClick={handleSubscribe}
        disabled={status === 'loading'}
        className="btn-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold shadow-sm disabled:opacity-60"
        style={{
          backgroundColor: 'var(--badge-bg)',
          color: 'var(--badge-text)',
          border: '1px solid var(--border-color)',
        }}
      >
        <BellRing className="h-4 w-4 shrink-0" />
        <span>
          {status === 'loading' ? 'Подключаем...' : 'Уведомить, когда заказ будет готов'}
        </span>
      </button>

      {errorText && (
        <p className="text-center text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          {errorText}
        </p>
      )}
    </div>
  );
}
