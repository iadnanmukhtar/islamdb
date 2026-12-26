// The published Sunnah rotates at 05:00 UTC.
export const sunnahDay = (now = Date.now()) => Math.floor((now - 5 * 3600000) / 86400000);
export const sunnahBooks = ["mujtaba", "adhkar", "yawm-laylah", "hisn", "fadail"] as const;
export const sunnahBookPath = new RegExp("^/(?:" + sunnahBooks.join("|") + "):[\\w.-]+$");
