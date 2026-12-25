import { SectionNavigation } from "../../shared/section-navigation";
import { collections } from "./collections";

export function BookCollectionNav(p: { collection: string }) {
  const items = collections.map(([id, label]) => ({
    label, value: id, href: "/books?" + id, get current() { return p.collection === id; },
  }));
  return <SectionNavigation label="Book collections" caption="Collection" items={items} />;
}
