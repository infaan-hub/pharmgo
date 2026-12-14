/** 24/7 platform support (WhatsApp). Shown on public entry pages and in
 *  the signed-in sidebar. */
export const SUPPORT_WHATSAPP_DISPLAY =
  process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP_DISPLAY || "+255 700 000 000";

export const SUPPORT_WHATSAPP_NUMBER =
  process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "255700000000";

export function supportWhatsAppUrl(message?: string): string {
  const text = message
    ? `?text=${encodeURIComponent(message)}`
    : "";
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}${text}`;
}
