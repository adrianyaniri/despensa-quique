export const STORE_INFO = {
  address: 'Gibraltar 1051, Hurlingham',
  city: 'Hurlingham, Buenos Aires',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Gibraltar+1051%2C+Hurlingham%2C+Buenos+Aires',
  schedules: {
    winter: {
      label: 'Invierno',
      morning: '9:00 a 14:00',
      afternoon: '17:00 a 21:30'
    },
    summer: {
      label: 'Verano',
      morning: '9:00 a 14:00',
      afternoon: '17:30 a 22:00'
    }
  }
};

const BA_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Argentina/Buenos_Aires',
  weekday: 'short',
  month: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false
});

/**
 * Computes real-time open/closed status for Despensa Quique in Argentina time.
 * Monday–Saturday: 09:00–14:00, plus 17:00–21:30 (winter) or 17:30–22:00 (summer).
 * Closed on Sundays.
 *
 * @param {Date} [date=new Date()]
 * @returns {{ isOpen: boolean, season: 'summer'|'winter', label: string }}
 */
export function getStoreOpenStatus(date = new Date(), overrideOptions = null) {
  const parts = {};
  for (const part of BA_FORMATTER.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const weekday = parts.weekday || 'Mon';
  const month = Number(parts.month) || 1;
  const rawHour = Number(parts.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.minute) || 0;
  const mins = hour * 60 + minute;

  // Southern Hemisphere summer schedule: October through March
  const season = month >= 10 || month <= 3 ? 'summer' : 'winter';
  const afternoonStart = season === 'summer' ? 17 * 60 + 30 : 17 * 60;
  const afternoonEnd = season === 'summer' ? 22 * 60 : 21 * 60 + 30;
  const afternoonStartText = season === 'summer' ? '17:30' : '17:00';
  const afternoonEndText = season === 'summer' ? '22:00' : '21:30';

  const notice = String(overrideOptions?.store_notice || '').trim();
  const mode = overrideOptions?.store_status_mode;

  if (mode === 'force_open') {
    return { isOpen: true, season, label: notice || 'Abierto ahora', notice };
  }

  if (mode === 'force_closed') {
    return { isOpen: false, season, label: notice || 'Cerrado momentáneamente', notice };
  }

  if (weekday === 'Sun') {
    return { isOpen: false, season, label: 'Cerrado hoy · Abre lunes 9:00', notice };
  }

  if (mins >= 9 * 60 && mins < 14 * 60) {
    return { isOpen: true, season, label: 'Abierto ahora · Hasta las 14:00', notice };
  }

  if (mins >= afternoonStart && mins < afternoonEnd) {
    return { isOpen: true, season, label: `Abierto ahora · Hasta las ${afternoonEndText}`, notice };
  }

  if (mins < 9 * 60) {
    return { isOpen: false, season, label: 'Abre hoy a las 9:00', notice };
  }

  if (mins >= 14 * 60 && mins < afternoonStart) {
    return { isOpen: false, season, label: `Vuelve a abrir a las ${afternoonStartText}`, notice };
  }

  return {
    isOpen: false,
    season,
    label: weekday === 'Sat' ? 'Cerrado ahora · Abre lunes 9:00' : 'Cerrado ahora · Abre mañana 9:00',
    notice
  };
}
