export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  flush(): void;
  cancel(): void;
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: A | undefined;
  const run = () => {
    timer = undefined;
    if (pending) {
      const args = pending;
      pending = undefined;
      fn(...args);
    }
  };
  const d = ((...args: A) => {
    pending = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, wait);
  }) as Debounced<A>;
  d.flush = () => {
    if (timer) clearTimeout(timer);
    run();
  };
  d.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };
  return d;
}

/**
 * At most one call per `wait` ms while calls keep coming: the first goes at once, then the latest one at the end
 * of each interval (a drag that should update the light while the finger moves, not only when it stops).
 */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, wait: number, now: () => number = () => Date.now()): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: A | undefined;
  let last = -Infinity;
  const run = () => {
    timer = undefined;
    if (!pending) return;
    const args = pending;
    pending = undefined;
    last = now();
    fn(...args);
  };
  const t = ((...args: A) => {
    pending = args;
    if (timer) return;
    const left = wait - (now() - last);
    if (left <= 0) run();
    else timer = setTimeout(run, left);
  }) as Debounced<A>;
  t.flush = () => {
    if (timer) clearTimeout(timer);
    run();
  };
  t.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };
  return t;
}
