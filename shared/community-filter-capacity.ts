// Bound each process independently so a burst across many client addresses
// leaves capacity for ordinary reader pages.
export const communityFilterConcurrency = 4;
export const communityFiltersBusy = "Community filters are busy. Please try again shortly.";
