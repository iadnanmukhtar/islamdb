import { createMemo, For, Show } from "solid-js";
import { corpusRows, type CorpusAnalysis } from "../../../../shared/dictionary-corpus";

const fields = [
  { key: "attached", label: "Word parts" },
  { key: "lemma", label: "Lemma" },
  { key: "stem", label: "Stem" },
] as const;

export function DictionaryCorpus(p: { analyses: CorpusAnalysis[] }) {
  const rows = createMemo(() => corpusRows(p.analyses));
  return (
    <table class="dictionary-corpus" aria-label="Corpus analysis">
      <thead>
        <tr>
          <th scope="col">Part of speech</th>
          <For each={fields}>{({ label }) => <th scope="col">{label}</th>}</For>
        </tr>
      </thead>
      <tbody>
        <For each={rows()}>
          {(row) => (
            <tr>
              <td>
                {row.part}
                <Show when={row.features}>
                  <span class="dictionary-grammar">{row.features}</span>
                </Show>
              </td>
              <For each={fields}>
                {({ key, label }) => (
                  <td>
                    <span class="dictionary-field" aria-hidden="true">
                      {label}
                    </span>
                    <For
                      each={key === "attached" ? [...row.attached.values()] : [row[key]]}
                      fallback="—"
                    >
                      {(value) => (
                        <bdi lang="ar" dir="rtl">
                          {value?.replaceAll("+", " + ") || "—"}
                        </bdi>
                      )}
                    </For>
                  </td>
                )}
              </For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}
