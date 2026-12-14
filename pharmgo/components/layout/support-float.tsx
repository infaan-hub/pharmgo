"use client";

import { ChatIcon } from "@/components/ui/icons";
import { SUPPORT_WHATSAPP_NUMBER } from "@/lib/support";

/** Floating WhatsApp support button (public entry pages only — rendered
 *  by Shell on the picker and pharmacy sign-in pages). */
export function SupportFloat() {
  return (
    <a
      href={`https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(
        "Hello PharmGo support, I need help with my pharmacy account.",
      )}`}
      target="_blank"
      rel="noreferrer"
      aria-label="24/7 support on WhatsApp"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-3 text-sm font-bold text-white shadow-[0_10px_30px_rgba(37,211,102,0.45)] transition hover:brightness-110 print:hidden"
    >
      <ChatIcon size={19} />
      <span className="hidden sm:inline">24/7 Support</span>
    </a>
  );
}
