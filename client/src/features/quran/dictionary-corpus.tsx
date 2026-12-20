import { For, Show } from "solid-js";
import {
  describeGrammar,
  quranCorpus,
  type CorpusAnalysis,
} from "../../../../shared/dictionary-corpus";
import { readerHref } from "../../shared/reader-link";

const fields = ["lemma", "stem", "root"] as const;

export function DictionaryCorpus(p: { analyses: CorpusAnalysis[] }) {
  return (
    <>
      <table class="dictionary-corpus" aria-label="Corpus analysis">
        <thead>
          <tr>
            <th scope="col">Part of speech</th>
            <th scope="col">Lemma</th>
            <th scope="col">Stem</th>
            <th scope="col">Root</th>
            <th scope="col">Āyah</th>
          </tr>
        </thead>
        <tbody>
          <For each={p.analyses}>
            {(row) => {
              const grammar = describeGrammar(row.pos, row.grammar);
              return (
                <tr>
                  <td>
                    {grammar.part}
                    <Show when={grammar.features}>
                      <span class="dictionary-grammar">{grammar.features}</span>
                    </Show>
                    <Show when={row.segments.includes("+")}>
                      <bdi lang="ar" dir="rtl">
                        {row.segments.replaceAll("+", " + ")}
                      </bdi>
                    </Show>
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
                  <td>
                    <a
                      class="dictionary-reference"
                      href={readerHref("/quran:" + row.ref)}
                    >
                      <bdi lang="ar" dir="rtl">
                        {row.label}
                      </bdi>
                    </a>
                    <Show when={row.count > 1}>
                      <span class="dictionary-grammar">
                        {row.count} occurrences
                      </span>
                    </Show>
                  </td>
                </tr>
              );
            }}
          </For>
        </tbody>
      </table>
      <div class="dictionary-corpus-credit">
        Source · <a href={quranCorpus.url}>{quranCorpus.name}</a>
      </div>
    </>
  );
}
