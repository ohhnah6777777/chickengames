export function KLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="Kootz Games" className={className}>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M20 15h8v15l13-15h10L36 32l15 17H41L28 34v15h-8z" fill="currentColor" />
    </svg>
  );
}
