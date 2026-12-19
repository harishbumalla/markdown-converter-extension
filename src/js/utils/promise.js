export function ensurePromiseWithResolvers(PromiseConstructor = Promise) {
  if (typeof PromiseConstructor.withResolvers === "function") return;

  Object.defineProperty(PromiseConstructor, "withResolvers", {
    configurable: true,
    writable: true,
    value() {
      let resolve;
      let reject;
      const promise = new PromiseConstructor((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
      });
      return { promise, resolve, reject };
    }
  });
}
