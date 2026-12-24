import { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';

const DISMISS_KEY = 'ariya_pwa_install_dismissed';

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [platform, setPlatform] = useState(null); // 'ios' | 'android' | null
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  useEffect(() => {
    if (isStandaloneMode()) return undefined;
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return undefined;
    } catch {
      // ignore storage errors
    }

    if (isIosSafari()) {
      setPlatform('ios');
      setVisible(true);
      return undefined;
    }

    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setPlatform('android');
      setVisible(true);
    };

    const onAppInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setVisible(false);
    }
    setDeferredPrompt(null);
  };

  if (!visible || !platform) return null;

  return (
    <div className="safe-bottom-offset fixed left-0 right-0 z-50 flex justify-center px-3 animate-cart-in">
      <div
        className="relative flex w-full max-w-[448px] items-start gap-3 rounded-2xl border p-3.5 shadow-float"
        style={{
          backgroundColor: '#FFFFFF',
          borderColor: 'rgba(124, 99, 62, 0.35)',
          color: '#1F2421',
        }}
      >
        <img
          src="/icon-192.png"
          alt="АРИЯ"
          className="h-11 w-11 shrink-0 rounded-xl border border-[#7C633E]/25 object-cover"
        />

        <div className="min-w-0 flex-1 pr-6">
          <div className="text-sm font-extrabold leading-tight text-[#3E2B45]">
            Установить приложение
          </div>

          {platform === 'ios' ? (
            <p className="mt-1 text-xs leading-relaxed text-[#5A635C]">
              Нажмите{' '}
              <span className="inline-flex items-center gap-0.5 font-bold text-[#1E633A]">
                «Поделиться» <Share className="inline h-3.5 w-3.5" />
              </span>{' '}
              →{' '}
              <span className="inline-flex items-center gap-0.5 font-bold text-[#1E633A]">
                «На экран Домой» <PlusSquare className="inline h-3.5 w-3.5" />
              </span>
            </p>
          ) : (
            <div className="mt-2">
              <button
                type="button"
                onClick={handleInstallAndroid}
                className="btn-press inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1E633A] px-3.5 text-xs font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Установить</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Закрыть подсказку"
          className="btn-press absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#FAF6F0] text-[#5A635C]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
