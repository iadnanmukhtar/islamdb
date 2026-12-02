import { Show } from "solid-js";
import { CommunityImage } from "./wall-media";
import { mediaUrl } from "./wall-controls";

export function CoverField(p: {
  value?: string;
  alt: string;
  busy: boolean;
  upload: (file: File) => void;
  remove: () => void;
}) {
  return <>
    <label>Cover image
      <input class="form-control form-control-sm" type="file" accept="image/png,image/jpeg,image/gif,image/webp"
        disabled={p.busy} onChange={e => {
          const file = e.currentTarget.files?.[0];
          if (file) p.upload(file);
        }} />
    </label>
    <Show when={p.value}>{value => <>
      <CommunityImage src={mediaUrl(value())} alt={p.alt} private />
      <button type="button" onClick={p.remove}>Remove cover</button>
    </>}</Show>
  </>;
}
