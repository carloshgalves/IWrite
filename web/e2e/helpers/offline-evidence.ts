import { writeFile } from "node:fs/promises";
import { test } from "@playwright/test";

/** Persist sanitized receipts even when the host runner uses only the line reporter. */
export async function recordOfflineEvidence(name: string, evidence: Record<string, unknown>) {
  const path = test.info().outputPath(`${name}.json`);
  await writeFile(path, JSON.stringify(evidence, null, 2));
  await test.info().attach(name, { path, contentType: "application/json" });
}
