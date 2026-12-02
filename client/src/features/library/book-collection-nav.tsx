import { SectionNavigation } from "../../shared/section-navigation";
import { useNavigate } from "@solidjs/router";
import { collections } from "./collections";

export function BookCollectionNav(p: { collection: string }) {
  const go = useNavigate();
  const items = collections.map(([id, label]) => ({
    label, value: id, href: "/books?" + id, get current() { return p.collection === id; },
  }));
  return <SectionNavigation label="Book collections" caption="Collection" pickerLabel="Book collection"
    items={items} onSelect={id => go("/books?" + id)} />;
}
