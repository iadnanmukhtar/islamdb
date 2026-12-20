import { createMemo, For, Show } from "solid-js";
import { corpusRows, type CorpusAnalysis } from "../../../../shared/dictionary-corpus";

const fields = ["lemma", "stem", "root"] as const;

export function DictionaryCorpus(p: { analyses: CorpusAnalysis[] }) {
  const rows = createMemo(() => corpusRows(p.analyses));
  return (
    <table class="dictionary-corpus" aria-label="Corpus analysis">
      <thead>
        <tr>
          <th scope="col">Part of speech</th>
          <For each={fields}>{(field) => <th scope="col">{field}</th>}</For>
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
                <For each={[...row.attached.values()]}>
                  {(segments) => (
                    <bdi lang="ar" dir="rtl">
                      {segments.replaceAll("+", " + ")}
                    </bdi>
                  )}
                </For>
              </td>
              <For each={fields}>
                {(field) => (
                  <td>
                    <span class="dictionary-field" aria-hidden="true">
                      {field}
                    </span>
                    <bdi lang="ar" dir="rtl">
                      {row[field] || "—"}
                    </bdi>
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
