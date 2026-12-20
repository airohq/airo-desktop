const { _electron: electron } = require("playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fixture = require("../tests/fixture.cjs");

async function preview() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "airo-preview-"));
  const file = path.join(dir, "state.json");
  const config = path.join(dir, "config");
  const account = "alex@example.com";
  const tenant = "acme";
  const project = "acme-development";
  fs.writeFileSync(
    file,
    JSON.stringify({
      account,
      tenant,
      project,
      options: {
        account: [account],
        tenant: [tenant],
        project: [project, "acme-other"],
      },
      agents: { assistant: {}, developer: {}, reviewer: {} },
      triggers: [],
      chat: [],
      samples: ["slack", "ci"].map((connector) => ({
        metadata: {
          name: "acme-" + connector,
          uid: "acme-" + connector,
          generation: 1,
          resourceVersion: "1",
          labels: { "airohq.dev/tenant": tenant },
        },
        spec: {
          connectorRef: { name: connector },
          ...(connector === "slack"
            ? { slack: { teamID: "T123" } }
            : { cloudevents: { tokenSecretRef: { name: "build-events" } } }),
        },
        status: {
          conditions: [{ type: "Ready", status: "True" }],
          account: { name: connector === "slack" ? "Acme" : "Build events" },
        },
      })),
      provider: {
        metadata: {
          name: "acme-demo",
          uid: "acme-demo",
          generation: 1,
          resourceVersion: "1",
          labels: { "airohq.dev/tenant": tenant },
        },
        spec: { type: "OpenAICompatible", baseURL: "https://example.com/v1" },
        status: {
          conditions: [{ type: "Ready", status: "True" }],
          modelCount: 2,
          request: "demo-key",
          audience: "fixture",
        },
      },
    }),
  );
  let stop;
  await fixture.start(file, config, {
    after: (fn) => {
      stop = fn;
    },
  });
  try {
    const app = await electron.launch({
      args: ["--user-data-dir=" + path.join(dir, "profile"), "."],
      env: { ...process.env, KUBECONFIG: config },
    });
    try {
      const main = await app.firstWindow();
      await main.getByRole("button", { name: "Account and tenant" }).click();
      const opened = app.waitForEvent("window");
      await main.getByRole("button", { name: "Tenant settings…" }).click();
      const settings = await opened;
      await settings.getByText("acme-demo", { exact: true }).waitFor();
      if (process.env.AIRO_PREVIEW)
        await settings.screenshot({
          path: "/tmp/airo-tenant.png",
          scale: "css",
        });
      console.log("Tenant preview ready. Quit Airo to end the preview.");
      await app.waitForEvent("close", { timeout: 0 });
    } catch (error) {
      await app.close();
      throw error;
    }
  } finally {
    stop();
    fs.rmSync(dir, { recursive: true });
  }
}
preview();
