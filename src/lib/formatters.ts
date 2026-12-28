import type { PropertyRecord } from '@/types/realestate';

export function formatManYen(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (Math.abs(value) >= 10000) {
    const oku = Math.floor(Math.abs(value) / 10000);
    const rem = Math.round(Math.abs(value) % 10000);
    const sign = value < 0 ? '-' : '';
    return rem > 0 ? `${sign}${oku}億${rem.toLocaleString('ja-JP')}万円` : `${sign}${oku}億円`;
  }
  return `${Math.round(value).toLocaleString('ja-JP')}万円`;
}

export function formatYen(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `¥${Math.round(value).toLocaleString('ja-JP')}`;
}

export function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatArea(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}㎡`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}/${m}/${day}`;
}

/**
 * 理論価格との乖離率（正の値＝割安、負の値＝割高）
 * 二次予測価格を優先し、未算出時は一次予測価格または10年DCF理論価格を参照
 */
export function getReferenceValuation(item: PropertyRecord): number | null {
  return (
    item.evaluation.secondStagePredictedPrice ??
    item.evaluation.firstStagePredictedPrice ??
    item.evaluation.dcfTheoreticalPrice ??
    null
  );
}

export function getDiscountRate(item: PropertyRecord): number | null {
  const ref = getReferenceValuation(item);
  if (!ref || !item.price || item.price <= 0) return null;
  return ((ref - item.price) / ref) * 100;
}

export function getPrimaryArea(item: PropertyRecord): { label: string; value: number | null } {
  if (item.propertyType === 'mansion') {
    return { label: '専有', value: item.senyuMenseki };
  }
  if (item.propertyType === 'tochi') {
    return { label: '土地', value: item.tochiMenseki };
  }
  return {
    label: item.tatemonoMenseki ? '建物' : '土地',
    value: item.tatemonoMenseki ?? item.tochiMenseki,
  };
}

export function getPrimaryWalkMinutes(item: PropertyRecord): number | null {
  if (!item.routes.length) return null;
  return item.routes[0].walkMinute ?? null;
}

export function getPrimaryStationText(item: PropertyRecord): string {
  if (!item.routes.length) return item.traffic || '交通情報なし';
  const r = item.routes[0];
  const walk = r.walkMinute !== null ? ` 徒歩${r.walkMinute}分` : '';
  return `${r.railway} ${r.station}駅${walk}`;
}

/**
 * Only permit http: and https: URLs for external links (blocks javascript:, data:, etc.)
 */
export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replaceAll('"', '""')}"`;
}
