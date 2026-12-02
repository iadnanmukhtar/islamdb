function describeError(value: unknown) {
  const error = value instanceof Error ? value : new Error(
    typeof value === "string" ? value : "Unknown failure",
  );
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  // SQL driver messages can echo query fragments and bound record values.
  const message = "sql" in error && code ? undefined : error.message
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, "[URL]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(password|token|secret|api[_-]?key|authorization|cookie)\s*[:=]\s*\S+/gi, "$1=[redacted]")
    .replace(/\s+/g, " ").slice(0, 500);
  return { name: error.name, code, message };
}

export function logFailure(event: string, error: unknown, context: Record<string, unknown> = {}) {
  console.error(JSON.stringify({
    timestamp: new Date().toISOString(),
    event,
    ...context,
    error: error === undefined ? undefined : describeError(error),
    cause: error instanceof Error && error.cause != null ? describeError(error.cause) : undefined,
  }));
}
