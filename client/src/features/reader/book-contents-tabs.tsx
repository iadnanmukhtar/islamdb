import { ViewTabs } from "../../shared/view-tabs";

export function BookContentsTabs<Key extends string>(p: {
  id: string;
  labels: Record<Key, string>;
  selected: Key;
  onSelect: (key: Key) => void;
}) {
  return <ViewTabs {...p} prefix="toc" label="Contents views" />;
}
