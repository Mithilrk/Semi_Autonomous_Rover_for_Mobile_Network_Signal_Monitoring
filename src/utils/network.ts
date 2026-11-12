// Cellular Network & RAT utility functions

export type NetworkRAT = '4G' | '2G' | 'UNKNOWN';
export type LTEBand = 'B3' | 'B5' | 'B40' | 'OTHER';

/**
 * Normalizes any network/modem string (LTE, GSM, etc.) into standard RAT categories (4G LTE or 2G GSM).
 */
export function normalizeRat(networkStr: string = ''): NetworkRAT {
  const upper = (networkStr || '').toUpperCase();
  if (upper.includes('LTE') || upper.includes('4G') || upper.includes('CAT-1') || upper.includes('CAT1')) {
    return '4G';
  }
  if (upper.includes('GSM') || upper.includes('2G') || upper.includes('GPRS') || upper.includes('EDGE')) {
    return '2G';
  }
  return 'UNKNOWN';
}

/**
 * Normalizes LTE frequency bands (B3 1800MHz, B5 850MHz, B40 2300MHz)
 */
export function normalizeBand(bandStr: string = ''): LTEBand {
  const upper = (bandStr || '').toUpperCase().trim();
  // Check B40 first to prevent '2300' matching '3'
  if (/\b(B40|BAND\s*40|2300)\b/i.test(upper) || upper.includes('BAND40') || upper.includes('2300')) return 'B40';
  if (/\b(B3|BAND\s*3|1800)\b/i.test(upper) || upper.includes('BAND3') || upper.includes('1800')) return 'B3';
  if (/\b(B5|BAND\s*5|850)\b/i.test(upper) || upper.includes('BAND5') || upper.includes('850')) return 'B5';
  return 'OTHER';
}
