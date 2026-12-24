import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  Instagram,
  MapPin,
  Navigation,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { ActiveOrderBar } from '../components/ActiveOrderBar';
import { MobileShell } from '../components/MobileShell';
import { getShortAddress } from '../utils/format';

function isCafeOpenNow(workingHours = '') {
  const match = workingHours.match(/(\d{2}):(\d{2})\s*[—–-]\s*(\d{2}):(\d{2})/);
  if (!match) return true;
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}

const LOCATION_STYLES = {
  classic: {
    cardBg: '#FFFFFF',
    accent: '#1E633A',
    secondary: '#7C633E',
    heading: '#3E2B45',
    text: '#1F2421',
    chipBg: 'rgba(30, 99, 58, 0.1)',
    chipText: '#1E633A',
    border: 'rgba(124, 99, 62, 0.35)',
    photo: '/images/cafe-classic.jpg',
    photoPosition: 'center center',
    overlay:
      'linear-gradient(180deg, rgba(16, 26, 20, 0.12) 0%, rgba(16, 26, 20, 0.04) 48%, rgba(16, 26, 20, 0.72) 100%)',
    tagLabel: 'Традиции',
  },
  loft: {
    cardBg: '#FFFFFF',
    accent: '#873523',
    secondary: '#C2824B',
    heading: '#1F1F1E',
    text: '#1F1F1E',
    chipBg: 'rgba(236, 166, 68, 0.2)',
    chipText: '#873523',
    border: 'rgba(150, 145, 138, 0.5)',
    photo: '/images/cafe-loft.webp',
    photoPosition: 'center 62%',
    overlay:
      'linear-gradient(180deg, rgba(20, 17, 15, 0.12) 0%, rgba(20, 17, 15, 0.04) 48%, rgba(20, 15, 13, 0.74) 100%)',
    tagLabel: 'Атмосфера',
  },
};

export function HomePage() {
  const [cafes, setCafes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getCafes()
      .then((data) => {
        if (active) setCafes(data);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Не удалось загрузить список кофеен.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <MobileShell theme="classic">
      {/* Верхний атмосферный блок */}
      <header className="relative overflow-hidden px-5 pb-6 pt-7 text-center">
        <div
          className="pointer-events-none absolute -top-16 -left-16 h-48 w-48 rounded-full opacity-15"
          style={{ backgroundColor: '#1E633A' }}
        />
        <div
          className="pointer-events-none absolute -top-10 -right-12 h-40 w-40 rounded-full opacity-15"
          style={{ backgroundColor: '#7C633E' }}
        />

        <div className="relative mx-auto w-44 max-w-[54vw] animate-pop-in">
          <img
            src="/images/ariya-logo.png"
            alt="Ария — Мастерская сладостей"
            className="h-auto w-full select-none object-contain mix-blend-multiply"
          />
        </div>

        <div
          className="relative mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tracking-wide animate-fade-up"
          style={{
            backgroundColor: 'rgba(124, 99, 62, 0.12)',
            color: '#7C633E',
            '--delay': '70ms',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>г. Георгиевск • 2 кофейни</span>
        </div>

        <p
          className="relative mx-auto mt-3 max-w-[320px] text-[15px] leading-relaxed animate-fade-up"
          style={{ color: '#5A635C', '--delay': '130ms' }}
        >
          Авторские десерты, спешелти-кофе и уютные завтраки. Выберите точку и закажите прямо к столу или с собой.
        </p>
      </header>

      {/* Карточки 2 локаций */}
      <main className="flex-1 space-y-4 px-4 pb-8">
        {loading && (
          <div className="space-y-4">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-56 animate-pulse rounded-3xl bg-white/70"
                style={{ border: '1px solid rgba(124, 99, 62, 0.2)' }}
              />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-2xl bg-red-50 p-4 text-center text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {!loading &&
          !error &&
          cafes.map((cafe, index) => {
            const style = LOCATION_STYLES[cafe.theme_slug] || LOCATION_STYLES.classic;
            const open = isCafeOpenNow(cafe.working_hours);

            return (
              <section
                key={cafe.id}
                className="overflow-hidden rounded-[28px] shadow-card animate-fade-up hover:shadow-lg transition-shadow duration-300"
                style={{
                  backgroundColor: style.cardBg,
                  border: `1.5px solid ${style.border}`,
                  '--delay': `${180 + index * 110}ms`,
                }}
              >
                {/* Фото-шапка карточки с лёгким нижним затемнением для читаемости */}
                <div className="group relative flex min-h-[196px] flex-col justify-between overflow-hidden px-5 py-4 text-white">
                  <img
                    src={style.photo}
                    alt={cafe.name}
                    style={{ objectPosition: style.photoPosition }}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div
                    className="absolute inset-0"
                    style={{ background: style.overlay }}
                    aria-hidden="true"
                  />

                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-black/35 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider backdrop-blur-sm">
                      {style.tagLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          open ? 'bg-emerald-300' : 'bg-amber-300'
                        }`}
                      />
                      {open ? 'Открыто' : 'Закрыто'}
                    </span>
                  </div>

                  <div className="relative z-10 pt-8">
                    <h2 className="text-xl font-bold leading-snug drop-shadow-sm">
                      {cafe.name}
                    </h2>
                    <p className="mt-0.5 text-sm text-white/90 drop-shadow-sm">
                      {cafe.concept_subtitle}
                    </p>
                  </div>
                </div>

                {/* Контент карточки и крупные кнопки для большого пальца */}
                <div className="space-y-4 p-5" style={{ color: style.text }}>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2.5">
                      <MapPin className="h-4 w-4 shrink-0" style={{ color: style.accent }} />
                      <span className="font-medium">{getShortAddress(cafe.address)}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 shrink-0" style={{ color: style.secondary }} />
                      <span className="font-medium">
                        {cafe.working_days || 'Ежедневно'} {cafe.working_hours} • {cafe.tables_count} столов
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-[auto_1fr] gap-2.5">
                    {cafe.map_link && (
                      <a
                        href={cafe.map_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-press flex h-12 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold hover:brightness-95"
                        style={{
                          backgroundColor: style.chipBg,
                          color: style.chipText,
                          border: `1px solid ${style.border}`,
                        }}
                      >
                        <Navigation className="h-4 w-4" />
                        <span>Маршрут</span>
                      </a>
                    )}
                    <Link
                      to={`/menu?cafe=${cafe.id}`}
                      className="btn-press flex h-12 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-bold text-white shadow-sm hover:brightness-110"
                      style={{ backgroundColor: style.accent }}
                    >
                      <span>Открыть меню</span>
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </section>
            );
          })}
      </main>

      {/* Подвал: соцсети и ссылка для персонала */}
      <footer
        className="safe-pb px-5 pt-5 text-center"
        style={{ borderTop: '1px solid rgba(124, 99, 62, 0.18)' }}
      >
        <p className="text-xs font-medium" style={{ color: '#6D7D69' }}>
          Есть QR-код на столе? Просто отсканируйте его камерой телефона.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <a
            href="https://www.instagram.com/ms_ariya/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press flex h-11 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-white shadow-sm hover:brightness-110"
            style={{
              background: 'linear-gradient(135deg, #833AB4 0%, #FD1D1D 55%, #F77737 100%)',
            }}
          >
            <Instagram className="h-4 w-4" />
            <span>Instagram</span>
          </a>

          <a
            href="https://t.me/ms_AriyA"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press flex h-11 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-white shadow-sm hover:brightness-110"
            style={{ backgroundColor: '#229ED9' }}
          >
            <Send className="h-4 w-4" />
            <span>Telegram</span>
          </a>
        </div>

        <Link
          to="/staff"
          className="btn-press mt-3 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-semibold hover:brightness-95"
          style={{
            backgroundColor: 'rgba(62, 43, 69, 0.07)',
            color: '#3E2B45',
          }}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Вход для персонала</span>
        </Link>
      </footer>

      <ActiveOrderBar />
    </MobileShell>
  );
}
