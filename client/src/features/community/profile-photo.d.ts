export function createPhotoEditor(form: HTMLFormElement): {
  reset(author: Record<string, unknown>): void;
  value(): string | null | undefined;
  cancel(): void;
};
