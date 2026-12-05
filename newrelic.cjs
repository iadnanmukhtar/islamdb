exports.config = {
  application_logging: { forwarding: { enabled: true } },
  logging: { level: "info" },
  instrumentation: { timers: { enabled: false } },
  allow_all_headers: true,
  attributes: {
    exclude: ["request", "response"].flatMap(direction =>
      ["cookie", "authorization", "proxyAuthorization", "setCookie*", "x*"].map(
        header => `${direction}.headers.${header}`,
      ),
    ),
  },
};
