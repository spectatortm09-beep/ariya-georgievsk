export function formatPrice(value) {
  const num = Number(value || 0);
  return `${Math.round(num).toLocaleString('ru-RU')} ₽`;
}

export function getShortAddress(address = '') {
  const parts = address.split(',').map((p) => p.trim());
  if (parts.length >= 3) {
    return parts.slice(1).join(', ');
  }
  return address;
}

export function formatWaitTime(createdAtIso, nowMs = Date.now()) {
  const createdMs = new Date(createdAtIso).getTime();
  if (Number.isNaN(createdMs)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  return formatDuration(diffSec);
}

export function formatDuration(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) {
    return '—';
  }
  const diffSec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs} ч ${mins % 60} мин`;
  }
  if (mins === 0) {
    return `${secs} сек`;
  }
  return `${mins} мин ${String(secs).padStart(2, '0')} с`;
}

export function formatClockTime(createdAtIso) {
  const date = new Date(createdAtIso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function pluralizeItems(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} позиция`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} позиции`;
  return `${count} позиций`;
}
