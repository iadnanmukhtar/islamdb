import { useNavigate } from "@solidjs/router";
import { studyAddress } from "./quran-study-data";

// Keep the target only until the async Study reader mounts, including across routes.
let pendingHeroPath: string | undefined;

export function useStudyHeroNavigation() {
  const navigate = useNavigate();
  return (path: string) => {
    pendingHeroPath = path;
    navigate(path, { scroll: false });
  };
}

export function studyHeroLinkHandler(openAyah: (path: string) => void) {
  return (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.target || link.origin !== location.origin || link.hash || link.search || studyAddress(link.pathname)?.start == null) return;
    event.preventDefault();
    openAyah(link.pathname);
  };
}

export function consumeStudyHeroTarget(path: string) {
  const matches = pendingHeroPath === path;
  pendingHeroPath = undefined;
  return matches;
}
