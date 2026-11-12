// Helper utility to detect SIM Card carrier / operator in India
// from MCC-MNC codes (AT+CPSI) and operator strings (AT+COPS)

export interface SimProviderInfo {
  name: string;
  shortName: string;
  brandColor: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  techSupport: string;
  operatorCode: string;
  isRecognized: boolean;
}

export function detectSimProvider(networkStr = '', mccmncStr = ''): SimProviderInfo {
  const net = (networkStr || '').toUpperCase().trim();
  const code = (mccmncStr || '').trim().replace(/[^0-9-]/g, '');

  // Extract MCC and MNC if available (format: 404-45 or 405861 or 405-861)
  let mcc = '';
  let mnc = '';
  if (code.includes('-')) {
    const parts = code.split('-');
    mcc = parts[0] || '';
    mnc = parts[1] || '';
  } else if (code.length >= 5) {
    mcc = code.substring(0, 3);
    mnc = code.substring(3);
  }

  // 1. Reliance Jio (Pure 4G LTE)
  // MCC: 405, MNC: 840, 854..874
  const isJioMnc =
    mcc === '405' &&
    (mnc.startsWith('85') ||
      mnc.startsWith('86') ||
      mnc.startsWith('87') ||
      mnc === '840');
  const isJioNet = /\bJIO\b/i.test(net) || /\bRJIL\b/i.test(net) || /\bRELIANCE\b/i.test(net);

  if (isJioMnc || isJioNet) {
    return {
      name: 'Reliance Jio 4G',
      shortName: 'Jio',
      brandColor: '#0078d4',
      badgeBg: 'bg-blue-950/80',
      badgeBorder: 'border-blue-500/50',
      badgeText: 'text-blue-300',
      techSupport: 'Pure 4G LTE (No 2G/3G)',
      operatorCode: mccmncStr || '405-861',
      isRecognized: true,
    };
  }

  // 2. Bharti Airtel (4G LTE / 2G GSM)
  // MCC: 404 (MNC: 10, 45, 31, 40, 49, 70, 90..98) or MCC: 405 (MNC: 051..056, 070, 799, 800)
  const isAirtelMnc =
    (mcc === '404' &&
      ['02', '03', '10', '16', '31', '40', '45', '49', '70', '90', '92', '93', '94', '95', '96', '97', '98'].includes(
        mnc
      )) ||
    (mcc === '405' && ['051', '052', '053', '054', '055', '056', '070', '799', '800'].includes(mnc));
  const isAirtelNet = /\bAIRTEL\b/i.test(net) || /\bBHARTI\b/i.test(net);

  if (isAirtelMnc || isAirtelNet) {
    return {
      name: 'Bharti Airtel',
      shortName: 'Airtel',
      brandColor: '#ef4444',
      badgeBg: 'bg-red-950/80',
      badgeBorder: 'border-red-500/50',
      badgeText: 'text-red-300',
      techSupport: '4G LTE + 2G GSM Fallback',
      operatorCode: mccmncStr || '404-45',
      isRecognized: true,
    };
  }

  // 3. Vodafone Idea / Vi (4G LTE / 2G GSM)
  // Match only the whole word 'VI', 'VODAFONE', or 'IDEA' (avoids matching words like service, device, etc.)
  // MCC: 404 (MNC: 04, 07, 11, 13, 15, 20, 27, 43, 44, 46, 60, 84, 86, 88)
  // MCC: 405 (MNC: 66, 67, 750..756, 845..853, 925..929)
  const isViMnc =
    (mcc === '404' &&
      ['04', '07', '11', '13', '15', '20', '27', '43', '44', '46', '60', '84', '86', '88'].includes(mnc)) ||
    (mcc === '405' && (mnc.startsWith('75') || mnc.startsWith('84') || mnc.startsWith('92') || ['66', '67'].includes(mnc)));
  const isViNet = /\bVI\b/i.test(net) || /\bVODAFONE\b/i.test(net) || /\bIDEA\b/i.test(net);

  if (isViMnc || isViNet) {
    return {
      name: 'Vodafone Idea (Vi)',
      shortName: 'Vi',
      brandColor: '#f97316',
      badgeBg: 'bg-orange-950/80',
      badgeBorder: 'border-orange-500/50',
      badgeText: 'text-orange-300',
      techSupport: '4G LTE + 2G GSM Fallback',
      operatorCode: mccmncStr || '404-20',
      isRecognized: true,
    };
  }

  // 4. BSNL Mobile (2G / 3G / 4G)
  // MCC: 404 (MNC: 34, 38, 51..59, 62, 64, 66, 71..81)
  const isBsnlMnc =
    mcc === '404' &&
    ['34', '38', '51', '53', '54', '55', '57', '58', '59', '62', '64', '66', '71', '72', '73', '74', '75', '76', '77', '80', '81'].includes(
      mnc
    );
  const isBsnlNet = /\bBSNL\b/i.test(net) || /\bCELLONE\b/i.test(net) || /\bMTNL\b/i.test(net);

  if (isBsnlMnc || isBsnlNet) {
    return {
      name: 'BSNL Mobile',
      shortName: 'BSNL',
      brandColor: '#0284c7',
      badgeBg: 'bg-sky-950/80',
      badgeBorder: 'border-sky-500/50',
      badgeText: 'text-sky-300',
      techSupport: '2G / 3G / 4G Network',
      operatorCode: mccmncStr || '404-34',
      isRecognized: true,
    };
  }

  // Fallback for unknown / undetected SIM
  return {
    name: net && net !== '--' ? net : '--',
    shortName: net && net !== '--' ? net : '--',
    brandColor: '#6366f1',
    badgeBg: 'bg-slate-900',
    badgeBorder: 'border-slate-700',
    badgeText: 'text-slate-300',
    techSupport: 'Cellular',
    operatorCode: mccmncStr || '--',
    isRecognized: false,
  };
}
