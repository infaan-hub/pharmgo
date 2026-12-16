import * as React from "react";

type IconProps = React.SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...props }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (<Svg {...p}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9v11h14V9" /><path d="M9 20v-6h6v6" /></Svg>);
export const CartIcon = (p: IconProps) => (<Svg {...p}><circle cx="9" cy="20" r="1.6" /><circle cx="18" cy="20" r="1.6" /><path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .6h8.9a1 1 0 0 0 1-.8L20.5 7H6" /></Svg>);
export const PillIcon = (p: IconProps) => (<Svg {...p}><path d="M10.5 20.5a5.4 5.4 0 0 1-7.4-7.4l7.4-7.4a5.4 5.4 0 1 1 7.4 7.4l-7.4 7.4Z" /><path d="m7 10 7 7" /></Svg>);
export const BoxIcon = (p: IconProps) => (<Svg {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></Svg>);
export const BarcodeIcon = (p: IconProps) => (<Svg {...p}><path d="M4 4v16M8 4v16M11 4v16M15 4v16M18 4v16M21 4v16" strokeWidth={2.4} /></Svg>);
export const ChartIcon = (p: IconProps) => (<Svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /><path d="M2 20h20" /></Svg>);
export const UsersIcon = (p: IconProps) => (<Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" /><circle cx="17.5" cy="9" r="2.6" /><path d="M16 15.2c2.4.3 4.2 1.9 4.8 4.8" /></Svg>);
export const SettingsIcon = (p: IconProps) => (<Svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" /></Svg>);
export const BellIcon = (p: IconProps) => (<Svg {...p}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10.3 21a2 2 0 0 0 3.4 0" /></Svg>);
export const SearchIcon = (p: IconProps) => (<Svg {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></Svg>);
export const CameraIcon = (p: IconProps) => (<Svg {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4V8Z" /><circle cx="12" cy="13" r="3.5" /></Svg>);
export const ReceiptIcon = (p: IconProps) => (<Svg {...p}><path d="M5 3h14v18l-2.3-1.5L14.3 21l-2.3-1.5L9.7 21l-2.4-1.5L5 21V3Z" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></Svg>);
export const ClipboardIcon = (p: IconProps) => (<Svg {...p}><rect x="6" y="4" width="12" height="18" rx="2" /><path d="M9 4.5V3h6v1.5" /><path d="M9.5 12h5M9.5 16h5" /></Svg>);
export const BuildingIcon = (p: IconProps) => (<Svg {...p}><path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" /><path d="M14 9h5a1 1 0 0 1 1 1v11" /><path d="M2 21h20" /><path d="M7 8h4M7 12h4M7 16h4" /></Svg>);
export const LogoutIcon = (p: IconProps) => (<Svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></Svg>);
export const ChevronLeftIcon = (p: IconProps) => (<Svg {...p}><path d="m14 6-6 6 6 6" /></Svg>);
export const ArrowLeftIcon = (p: IconProps) => (<Svg {...p}><path d="M20 12H4" /><path d="m10 6-6 6 6 6" /></Svg>);
export const ChevronRightIcon = (p: IconProps) => (<Svg {...p}><path d="m10 6 6 6-6 6" /></Svg>);
export const PlusIcon = (p: IconProps) => (<Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>);
export const MinusIcon = (p: IconProps) => (<Svg {...p}><path d="M5 12h14" /></Svg>);
export const XIcon = (p: IconProps) => (<Svg {...p}><path d="M18 6 6 18M6 6l12 12" /></Svg>);
export const CheckIcon = (p: IconProps) => (<Svg {...p}><path d="m4 12.5 5 5L20 6.5" /></Svg>);
export const AlertIcon = (p: IconProps) => (<Svg {...p}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17.5h.01" /></Svg>);
export const DownloadIcon = (p: IconProps) => (<Svg {...p}><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M4 21h16" /></Svg>);
export const ChatIcon = (p: IconProps) => (<Svg {...p}><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5Z" /></Svg>);
export const MenuIcon = (p: IconProps) => (<Svg {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>);
export const TrashIcon = (p: IconProps) => (<Svg {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" /><path d="M10 11v6M14 11v6" /></Svg>);
export const PrinterIcon = (p: IconProps) => (<Svg {...p}><path d="M6 9V3h12v6" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" rx="1" /></Svg>);
export const ArrowRightIcon = (p: IconProps) => (<Svg {...p}><path d="M4 12h16" /><path d="m14 6 6 6-6 6" /></Svg>);
export const StarIcon = (p: IconProps) => (<Svg {...p}><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8L12 3Z" /></Svg>);
export const EyeIcon = (p: IconProps) => (<Svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></Svg>);
export const CardIcon = (p: IconProps) => (<Svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></Svg>);
export const CashIcon = (p: IconProps) => (<Svg {...p}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></Svg>);
export const PhoneIcon = (p: IconProps) => (<Svg {...p}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></Svg>);
export const LabelIcon = (p: IconProps) => (<Svg {...p}><path d="M12 2H4a2 2 0 0 0-2 2v8l9.3 9.3a1 1 0 0 0 1.4 0l8.6-8.6a1 1 0 0 0 0-1.4L12 2Z" /><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" /></Svg>);
export const CopyIcon = (p: IconProps) => (<Svg {...p}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></Svg>);
