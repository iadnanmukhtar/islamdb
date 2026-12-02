export function Icon(p: { name: string }) {
  return <i class={"bi bi-" + p.name} aria-hidden="true" />;
}
