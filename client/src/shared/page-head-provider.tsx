import { MetaContext, MetaProvider, type MetaContextType } from "@solidjs/meta";
import { useContext, type ParentProps } from "solid-js";
import { isServer } from "solid-js/web";

function PageHeadTags(p: ParentProps) {
  const parent = useContext(MetaContext)!;
  const tags = new Map<string, Parameters<MetaContextType["addTag"]>[0]>();
  const context: MetaContextType = {
    addTag(tag) {
      // Async SSR can replay a suspended subtree. Keep its final props and
      // hydration ID, while registering each unique page-head field only once.
      const key = tag.tag === "link" && ["canonical", "next", "prev"].includes(String(tag.props.rel))
        ? tag.props.rel : tag.tag === "meta" ? tag.name : undefined;
      const identity = tag.tag + ":" + (key || tag.id);
      const previous = tags.get(identity);
      if (previous) {
        Object.assign(previous, tag);
        return 0;
      }
      const entry = { ...tag };
      tags.set(identity, entry);
      return parent.addTag(entry);
    },
    removeTag: parent.removeTag,
  };
  return <MetaContext.Provider value={isServer ? context : parent}>{p.children}</MetaContext.Provider>;
}

export function PageHeadProvider(p: ParentProps) {
  return <MetaProvider><PageHeadTags>{p.children}</PageHeadTags></MetaProvider>;
}
