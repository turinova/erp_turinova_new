/** Promise race timeout — network hang ellen (App Review / watchdog). */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = 'timeout'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}
