import type { Row } from "../../shared/data";

// Exclude Drive metadata and derived HTML. Compare every editable field before
// accepting a newer server version as the base for a pending local edit.
export async function noteFingerprint(note: Row) {
  const data = JSON.stringify([
    note.source_key,
    note.source_title || "",
    note.source_url || "",
    note.title || "",
    note.markdown || "",
    note.tags || [],
    !!note.links_explicit,
    (note.attachments || []).map((a: Row) => [
      a.source_key,
      a.source_title,
      a.source_url,
    ]),
  ]);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(data),
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

// Drive supplies account timestamps. Device-only notes have no server clock.
export function draftMetadata(owner: string, previous: Row) {
  const now = owner === "device" ? new Date().toISOString() : undefined;
  return {
    owner, dirty: true, edit: crypto.randomUUID(),
    ...(now && {created_at: previous.created_at || now, updated_at: now}),
  };
}
