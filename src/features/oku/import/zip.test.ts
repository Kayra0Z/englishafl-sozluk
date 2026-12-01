import { describe, expect, it } from "vitest";
import { ImportError } from "../model";
import { createZip, inflate, ZipReader } from "./zip";

const deflated = async (data: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(
    await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer(),
  );

describe("zip", () => {
  it("reads back what it wrote", async () => {
    const zip = await createZip([{ name: "a.txt", data: new TextEncoder().encode("hello hello hello") }]);
    const reader = new ZipReader(new Uint8Array(await zip.arrayBuffer()));
    expect(await reader.text("a.txt")).toBe("hello hello hello");
  });

  it("refuses an entry that inflates past the limit instead of filling memory", async () => {
    const bomb = await deflated(new Uint8Array(2_000_000));
    expect(bomb.length).toBeLessThan(10_000);
    expect((await inflate(bomb, 2_000_000)).length).toBe(2_000_000);
    await expect(inflate(bomb, 1_000_000)).rejects.toEqual(new ImportError("corrupt", "inflates past the limit"));
  });

  it("calls an entry whose local header is out of range corrupt, not a crash", async () => {
    const zip = await createZip([{ name: "a.txt", data: new TextEncoder().encode("hello hello hello") }]);
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const eocd = bytes.length - 22;
    const central = new DataView(bytes.buffer).getUint32(eocd + 16, true);
    new DataView(bytes.buffer).setUint32(central + 42, bytes.length + 1000, true);
    await expect(new ZipReader(bytes).read("a.txt")).rejects.toBeInstanceOf(ImportError);
  });
});
