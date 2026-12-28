import type { JSX } from "solid-js";
import { ViewTabs } from "../../shared/view-tabs";

export function BookContentsTabs<Key extends string>(p: {
  id: string;
  labels: Record<Key, JSX.Element>;
  selected: Key;
  onSelect: (key: Key) => void;
}) {
  return <ViewTabs {...p} prefix="toc" label="Contents views" />;
}
