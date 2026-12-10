// Also embedded in the document head. Keep this predicate independent of module state.
export function canStartReader() {
  return (location.protocol === "https:" || location.protocol === "http:") &&
    !navigator.userAgent.includes("GoogleAdSenseInfeed");
}
