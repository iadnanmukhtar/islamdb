import type { Row } from "../../shared/data";
import { PickerResults } from "./picker-results";

export function SourceLookup(p: {
  type: string;
  query: string;
  select: (row: Row) => void;
}) {
  const path = () => p.query.trim()
    ? "/admin/content/suggestions/" + p.type + "?q=" + encodeURIComponent(p.query.trim())
    : "";
  return (
    <PickerResults path={path()}>
      {(r) => (
        <button class="hadith-picker-result" type="button" onClick={() => p.select(r)}>
          {r.arabic} · {r.display || r.english}
        </button>
      )}
    </PickerResults>
  );
}
