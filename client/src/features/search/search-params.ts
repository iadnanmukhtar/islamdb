import { restrictedTranslation } from "../../../../shared/quran-translation";
import { signedInUser } from "../account/google-sign-in";

// Old links and device history can still carry a member-only edition.
// Preserve free-text queries and any other selected books.
export function visibleSearchParams(search: string) {
  const params = new URLSearchParams(search);
  if (!signedInUser()) {
    for (const [key, value] of [...params]) {
      if (["b", "tafsir", "book", "translation", "work"].includes(key) && restrictedTranslation(value))
        params.delete(key, value);
    }
  }
  return params;
}
