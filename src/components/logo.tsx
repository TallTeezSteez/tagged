// The Tagged logo: Tagged's three board
// columns in mauve, pink and peach with the green check, on the shared theme's Mocha tile with a
// thin edge, so it sits with Drift's icon. Artwork, so it keeps its own colors in every look.
// Same shapes as public/icons/logo-light.svg / logo-dark.svg (the rounded tile) and
// logo-app-square.svg (the full-bleed home-screen square).

export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="60 60 904 904" width={size} height={size} aria-hidden className={`shrink-0 ${className}`}>
      <rect x="64" y="64" width="896" height="896" rx="200" fill="#1E1E2E" stroke="#45475A" strokeWidth="6" />
      <rect x="266" y="240" width="112" height="460" rx="56" fill="#CBA6F7" />
      <rect x="456" y="240" width="112" height="320" rx="56" fill="#F5C2E7" />
      <rect x="646" y="240" width="112" height="210" rx="56" fill="#FAB387" />
      <circle cx="512" cy="700" r="92" fill="#A6E3A1" />
      <path
        d="M473 702l28 28 51-55"
        fill="none"
        stroke="#11111B"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The mark next to the "Tagged" wordmark (Figtree 800, tight spacing). */
export function Logo({
  size = 28,
  textClass = "text-2xl",
  hideTextClass = "",
  className = "",
}: {
  size?: number;
  textClass?: string;
  /** Extra classes on the wordmark only (the folded menu hides it). */
  hideTextClass?: string;
  className?: string;
}) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <span className={`${textClass} leading-none font-semibold tracking-[-0.03em] ${hideTextClass}`}>Tagged</span>
    </span>
  );
}
