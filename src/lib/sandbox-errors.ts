/** React boundaries do not catch event-handler or asynchronous failures. */
export function attachSandboxErrorReporting(target: Window, report: (message: string, stack?: string) => void) {
  const onError = (event: ErrorEvent) => {
    // Ignore resource load failures without an actual JavaScript error message.
    if (event.message) report(event.message, event.error?.stack);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    report(reason instanceof Error ? reason.message : String(reason || "Unhandled promise rejection"), reason?.stack);
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}
