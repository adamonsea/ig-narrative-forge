import { isReaderFault } from "./eventSourceFailures";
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
  if (isReaderFault(message)) return "Curatr couldn't finish the last check. Try again.";
  if (/permission denied|pgrst|violates|relation .* does not exist|column .* does not exist|typeerror|referenceerror|syntaxerror|rangeerror|worker_limit|boot_error/i.test(message)) {
    return "Curatr couldn't finish the last check. Try again.";
  }
  if (/401|403|forbidden|unauthori[sz]ed|access denied/i.test(message)) {
    return "This site is blocking Curatr's visits.";
  }
  if (/404|not found/i.test(message)) {
    return "This page couldn't be found. The link may have changed.";
  }
  if (/500|502|503|504|timeout|timed out|network|failed to fetch|connection|econn/i.test(message)) {
    return "This site couldn't be reached. Curatr will check again automatically.";
  }
  return "Curatr couldn't read this source. Check the link and try again.";
}
