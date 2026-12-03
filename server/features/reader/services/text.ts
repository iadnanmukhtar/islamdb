export function trimToEmpty(value: string | null | undefined): string;
export function trimToEmpty<T>(value: T): T | string;
export function trimToEmpty(value: unknown) {
  if (!value) return "";
  return typeof value === "string" ? value.trim() : value;
}
