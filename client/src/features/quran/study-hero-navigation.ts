import { studyAddress } from "./quran-study-data";

export function studyHeroLinkHandler(openAyah: (path: string) => void) {
  return (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.target || link.origin !== location.origin || link.hash || link.search || studyAddress(link.pathname)?.start == null) return;
    event.preventDefault();
    openAyah(link.pathname);
  };
}
