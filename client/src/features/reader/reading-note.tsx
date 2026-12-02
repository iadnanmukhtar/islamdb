import Notebook from "../notebook/notebook";

export function ReminderNote(p: {
  id: number;
  reference: string;
  source?: { key: string; url: string };
  close: () => void;
}) {
  return (
    <Notebook
      source={{
        source_key: p.source?.key || "item:" + p.id,
        source_title: p.reference,
        source_url: p.source?.url || "/" + p.reference,
        version: 0,
        markdown: "",
      }}
      close={p.close}
    />
  );
}
