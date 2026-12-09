import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { readLimited } from "../server/body.js";

describe("request bodies", () => {
  it("reads a body that fits", async () => { expect((await readLimited(Readable.from([Buffer.from("ab"), Buffer.from("cd")]), 10)).toString()).toBe("abcd"); });
  it("stops reading a body that is too big", async () => { await expect(readLimited(Readable.from([Buffer.alloc(6), Buffer.alloc(6)]), 10)).rejects.toThrow("request body too large"); });
});
