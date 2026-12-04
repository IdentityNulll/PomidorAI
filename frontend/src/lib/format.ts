import { uz } from '../i18n/uz';

const MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];

/** Backend timestamps are naive UTC; mark them as UTC before parsing. */
function parse(value: string): Date {
  const iso = value.endsWith('Z') || value.includes('+') ? value : `${value}Z`;
  return new Date(iso);
}

/**
 * "Bugun, 10:17" / "Kecha, 18:02" / "2-dekabr, 10:17" / "2-dekabr 2025".
 * Written by hand: browsers' uz-UZ locale data is patchy and often falls
 * back to English month names or ISO digits.
 */
export function formatWhen(value: string, now = new Date()): string {
  const date = parse(value);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((today - day) / 86_400_000);

  if (days === 0) return `${uz.dateToday}, ${time}`;
  if (days === 1) return `${uz.dateYesterday}, ${time}`;
  const label = `${date.getDate()}-${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear()
    ? `${label}, ${time}`
    : `${label} ${date.getFullYear()}`;
}

/** Healthy, or a change that is not a disease (natural autumn colour). */
export function isHealthy(label: string | undefined): boolean {
  return label === uz.healthy || label === uz.autumnColour;
}
