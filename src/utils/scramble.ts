/**
 * Obfuscation, NOT encryption: the browser needs the data, so a determined person can recover it.
 * It only stops the data being readable in the HTML or lifted with a plain download.
 */
export function keystream(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s & 255;
  };
}

/** Build side. */
export function scramble(value: unknown): string {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const next = keystream(seed);
  const bytes = new TextEncoder().encode(JSON.stringify(value)).map((b) => b ^ next());
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `${seed.toString(36)}.${btoa(binary)}`;
}

/** Browser side. */
export function unscramble<T>(payload: string): T {
  const [seed, data] = payload.split('.');
  const next = keystream(parseInt(seed, 36));
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0) ^ next());
  return JSON.parse(new TextDecoder().decode(bytes));
}
