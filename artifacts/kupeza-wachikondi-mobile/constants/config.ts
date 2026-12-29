// Development API targets must be provided by the workflow or local environment.
const configuredDevelopmentApiBaseUrl =
  process.env.EXPO_PUBLIC_DEV_API_BASE?.trim() || '';

const configuredProductionApiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
  'https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io';

export const API_BASE_URL = (__DEV__
  ? configuredDevelopmentApiBaseUrl
  : configuredProductionApiBaseUrl
).replace(/\/+$/, '');
export const USE_LIVE_API = true;

export const SUPPORT_WHATSAPP =
  process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP?.trim() || '';

export function getSupportContact(
  message: string,
  configuredNumber = SUPPORT_WHATSAPP,
) {
  const normalizedNumber = configuredNumber.trim();
  if (!/^\+?[\d\s().-]+$/.test(normalizedNumber)) return null;

  const phone = normalizedNumber.replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(phone)) return null;

  return {
    channel: 'WhatsApp' as const,
    label: `+${phone}`,
    url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
  };
}
