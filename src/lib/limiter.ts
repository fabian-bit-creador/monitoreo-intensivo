/** Ejecuta tareas en orden de llegada, con un máximo simultáneo. */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function limited<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active += 1;
    try {
      return await task();
    } finally {
      // El lugar pasa directo a quien espera: nunca hay más de `max` a la vez.
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}
