export function HadithDetailLink(p: { href: string; onClick?: () => void }) {
  return (
    <a class="hadith-detail-link" href={p.href} onClick={p.onClick}
      aria-label="View hadith details" title="View hadith details">
      <i class="bi bi-info-circle" aria-hidden="true" />
    </a>
  );
}
