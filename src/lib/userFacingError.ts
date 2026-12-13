const errorText = (error: unknown): string => {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = error.message;
    return typeof message === "string" ? message : "";
  }
  return "";
};

/** Turn stored or service-side source failures into safe, useful owner language. */
export function sourceErrorMessage(error: unknown): string {
  const message = errorText(error);
  if (/401|403|forbidden|unauthori[sz]ed|permission denied|access denied/i.test(message)) {
    return "This site won't allow Curatr to read it.";
  }
  if (/404|not found/i.test(message)) {
    return "We couldn't find this page. Check the link and try again.";
  }
  if (/500|502|503|504|timeout|timed out|network|failed to fetch|connection|econn/i.test(message)) {
    return "We couldn't reach this site.";
  }
  return "We couldn't read events from this source. Check the link and try again.";
}
