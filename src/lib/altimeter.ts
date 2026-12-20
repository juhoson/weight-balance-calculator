import type { Metar } from '../types/route';

/**
 * The altimeter setting to give the pilot, in the units the country sets it in: in the US and others
 * reporting it in inches of mercury (a METAR's A group, e.g. A3012) it's the "altimeter" in inHg; elsewhere
 * the QNH in hPa. Taken from the report's own group, so no rounding from a conversion.
 */
export interface AltimeterSetting { label: 'QNH' | 'Altimeter'; value: string; unit: 'hPa' | 'inHg' }

export function altimeterSetting(m: Pick<Metar, 'raw' | 'qnhHpa'> | null | undefined): AltimeterSetting | null {
  if (!m) return null;
  const a = /(?:^|\s)A(\d{2})(\d{2})(?=\s|=|$)/.exec(m.raw ?? '');
  if (a) return { label: 'Altimeter', value: `${a[1]}.${a[2]}`, unit: 'inHg' };
  if (m.qnhHpa != null) return { label: 'QNH', value: String(Math.round(m.qnhHpa)), unit: 'hPa' };
  return null;
}

/** "QNH 1013" or "Altimeter 30.12 inHg"; "QNH –" when the report has neither. */
export const altimeterText = (m: Pick<Metar, 'raw' | 'qnhHpa'> | null | undefined): string => {
  const s = altimeterSetting(m);
  return s ? `${s.label} ${s.value}${s.unit === 'inHg' ? ' inHg' : ''}` : 'QNH –';
};
