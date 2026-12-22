import Matcher from "./worker?worker&inline";

// No user input is sent until the worker loads. A slow launch should never
// consume the time reserved for execution, especially when comparing patterns.
export function startJob(
  request: object,
  onMessage: (event: MessageEvent) => void,
  onError: (reason: string) => void,
  timeoutMessage: string,
) {
  const worker = new Matcher();
  let timer = window.setTimeout(
    () => fail("Could not start the regex worker."),
    5000,
  );
  let stopped = false;
  function cancel() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    worker.onmessage = worker.onerror = null;
    worker.terminate();
  }
  function fail(reason: string) {
    if (stopped) return;
    cancel();
    onError(reason);
  }
  worker.onerror = () =>
    fail("Could not run the regex worker in this browser.");
  worker.onmessage = ({ data }) => {
    if (stopped) return;
    if (data?.ready !== true) return fail("Unexpected regex worker response.");
    clearTimeout(timer);
    worker.onmessage = (event) => {
      if (stopped) return;
      // The editor receives structural findings before matching finishes.
      if (!event.data.findings) cancel();
      onMessage(event);
    };
    timer = window.setTimeout(() => fail(timeoutMessage), 750);
    worker.postMessage(request);
  };
  return cancel;
}
