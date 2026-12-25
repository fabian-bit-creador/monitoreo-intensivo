import { describe, expect, it } from "vitest";
import { createLimiter } from "./limiter";

describe("límite de tareas simultáneas", () => {
  it("nunca supera el máximo, respeta el orden y sigue después de un error", async () => {
    const limited = createLimiter(2);
    let active = 0;
    let peak = 0;
    const started: number[] = [];
    const results = await Promise.allSettled(Array.from({ length: 7 }, (_, index) => limited(async () => {
      started.push(index);
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      if (index === 1) throw new Error("falla");
      return index;
    })));

    expect(peak).toBe(2);
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
  });
});
