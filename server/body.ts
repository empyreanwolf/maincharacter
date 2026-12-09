/** Reads a request body, refusing one that grows past `max` bytes. */
export async function readLimited(stream: AsyncIterable<Buffer | string>, max: number): Promise<Buffer> {
  const parts: Buffer[] = []; let n = 0;
  for await (const c of stream) { const b = typeof c === "string" ? Buffer.from(c) : c; n += b.length; if (n > max) throw new Error("request body too large"); parts.push(b); }
  return Buffer.concat(parts);
}
export const MAX_BODY = 32 * 1024 * 1024;
