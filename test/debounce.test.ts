import { describe, expect, it, vi } from "vitest";
import { debounce, throttle } from "../src/debounce";

describe("debounce", () => {
  it("only fires the last call after the wait", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 200);
    d(1);
    d(2);
    vi.advanceTimersByTime(199);
    expect(fn).not.toHaveBeenCalled();
    d(3);
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(3);
    vi.useRealTimers();
  });
  it("flush fires immediately and cancel drops the pending call", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 200);
    d("a");
    d.flush();
    expect(fn).toHaveBeenCalledWith("a");
    d("b");
    d.cancel();
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("throttle", () => {
  it("sends the first call at once, then the latest one per interval, and the last one at the end", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const t = throttle(fn, 300, () => Date.now());
    t(1);
    expect(fn).toHaveBeenLastCalledWith(1);
    t(2);
    t(3);
    vi.advanceTimersByTime(299);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenLastCalledWith(3);
    t(4);
    t.flush();
    expect(fn).toHaveBeenLastCalledWith(4);
    expect(fn).toHaveBeenCalledTimes(3);
    t(5);
    t.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
