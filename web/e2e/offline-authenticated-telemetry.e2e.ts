import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { localPassword, manuscriptCanary, unlock } from "./helpers/offline-fixture";
import { prepareOwnerScene, withOwnerScene } from "./helpers/offline-owner-fixture";

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
test("authenticated Owner preparation and offline reading export no private canaries", async ({ page, context, request }) => {
  test.skip(process.env.IWRITE_TELEMETRY_E2E !== "1", "VALIDATION_BLOCKED: isolated Java-agent OTLP capture mode required.");
  test.setTimeout(120_000);
  const collector = process.env.IWRITE_TEST_OTLP_ENDPOINT;
  expect(Boolean(collector)).toBe(true);
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const canaries = [manuscriptCanary, "SYNTHETIC_PRIVATE_TITLE_304", localPassword,
    process.env.IWRITE_DEMO_AUTOR_A_PASSWORD!, process.env.IWRITE_DEMO_AUTOR_B_PASSWORD!];
  let browserLeaks = 0, telemetryRequests = 0, authenticatedPreparation = false;
  // Inspect in memory only. Functional auth/manuscript HTTP bodies are expected;
  // telemetry egress and console output must never contain them.
  context.on("request", outgoing => {
    if (/umami|telemetry|analytics|otlp|traces|collect/i.test(outgoing.url())) {
      telemetryRequests++;
      if (canaries.some(c => `${outgoing.url()} ${outgoing.postData() ?? ""}`.includes(c))) browserLeaks++;
    }
  });
  page.on("console", message => { if (canaries.some(c => message.text().includes(c))) browserLeaks++; });
  await withOwnerScene(page, async scene => {
    const grant = await prepareOwnerScene(page, scene);
    authenticatedPreparation = grant.contentText === manuscriptCanary;
    expect(authenticatedPreparation).toBe(true);
    await context.setOffline(true); await page.reload({ waitUntil: "domcontentloaded" });
    await unlock(page);
    await page.getByRole("button", { name: "Bloquear", exact: true }).click();
    await unlock(page);
  });
  // This distinct channel deliberately leaks synthetic values to prove detection.
  // Neither normal collection nor baseline evidence is cleared/reset.
  expect((await request.post(`${collector}/negative-control`, { data: canaries.slice(0, 3).join(" ") })).ok()).toBe(true);
  await expect.poll(async () => {
    const state = await (await request.get(collector!)).json();
    return Boolean(state.signals.traces?.batches && state.signals.logs?.batches && state.auth_login_span && state.offline_preparation_span);
  }, { timeout: 30_000 }).toBe(true);
  const state = await (await request.get(collector!)).json();
  expect(state.sha).toBe(sha);
  expect(state.leaks).toBe(0);
  expect(state.negative_control_detected).toBe(true);
  expect(browserLeaks).toBe(0);
  await test.info().attach("authenticated-telemetry-summary", {
    body: JSON.stringify({ sha, authenticatedPreparation, browserLeaks, telemetryRequests, ...state }, null, 2), contentType: "application/json",
  });
});
