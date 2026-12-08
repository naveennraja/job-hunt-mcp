import { mkdtemp, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, type ServerOptions } from "../src/server.js";

export const SAMPLE_PATH = resolve(import.meta.dirname, "..", "data", "sample-applications.json");

/** Fresh temp dir; optionally seeded with a copy of the sample file. */
export async function tempDataDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "job-hunt-mcp-"));
}

export async function copySampleTo(dir: string, name: string): Promise<string> {
  const dest = join(dir, name);
  await copyFile(SAMPLE_PATH, dest);
  return dest;
}

export async function writeRaw(dir: string, name: string, contents: string): Promise<string> {
  const dest = join(dir, name);
  await writeFile(dest, contents, "utf8");
  return dest;
}

/** Connect a real MCP client to the server over an in-memory transport. */
export async function connectClient(
  dataPath = SAMPLE_PATH,
  options: Omit<ServerOptions, "dataPath"> = {},
): Promise<Client> {
  const server = createServer({ ...options, dataPath });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

export function textOf(result: unknown): string {
  const content = (result as { content: { type: string; text: string }[] }).content;
  return content.map((c) => c.text).join("\n");
}
