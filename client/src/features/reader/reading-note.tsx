import { onMount } from "solid-js";
import { useNoteHost } from "../notebook/note-host";

export function ReminderNote(p: {
  id: number;
  reference: string;
  source?: { key: string; url: string };
  close: () => void;
}) {
  const host = useNoteHost();
  onMount(() => {
    host.open({
      source: {
        source_key: p.source?.key || "item:" + p.id,
        source_title: p.reference,
        source_url: p.source?.url || "/" + p.reference,
        version: 0,
        markdown: "",
      },
    });
    p.close();
  });
  return null;
}
