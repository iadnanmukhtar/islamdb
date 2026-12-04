import { PublishingMarkdown } from "../../shared/publishing-markdown";

import type { Kind } from "./content-editor";

export function isMarkdownField(kind: Kind, field: string) {
  if (kind === "ayah" && field === "body") return false;
  return /^(body|description|intro|text|footnotes?|note)(?:_en)?$/.test(field);
}

export function SourceField(p: {
  kind: Kind;
  field: string;
  groupLabel?: string;
  value: string;
  disabled: boolean;
  change: (text: string) => void;
}) {
  const label = () => [english() ? "English" : "Arabic", p.groupLabel?.toLowerCase()].filter(Boolean).join(" ");
  const english = () => p.field.endsWith("_en");
  return (
    <span class="content-editor-field">
      <span>{english() ? "English" : "Arabic"}</span>
      <PublishingMarkdown plainText={!isMarkdownField(p.kind, p.field)} label={label()} value={p.value} change={p.change} disabled={p.disabled}
          lang={english() ? "en" : "ar"} dir={english() ? "ltr" : "rtl"} />
    </span>
  );
}
