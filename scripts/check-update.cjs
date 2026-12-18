// Run on a disposable Linux runner. The updater replaces this copy in place.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  existsSync,
  unlinkSync,
} = require("node:fs");
const { join } = require("node:path");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");

async function smoke() {
  const temp = process.env.RUNNER_TEMP;
  const image = join(temp, "Airo.AppImage");
  const home = mkdtempSync(join(temp, "smoke-"));
  const marker = join(home, "started");
  // Older builds spawn the CLI directly. Native builds request the configured
  // credential plugin while restoring this disposable workspace.
  const kubeconfig = join(home, "config");
  writeFileSync(
    kubeconfig,
    JSON.stringify({
      apiVersion: "v1",
      kind: "Config",
      "current-context": "smoke",
      contexts: [
        {
          name: "smoke",
          context: {
            cluster: "local",
            user: "test",
            namespace: "test",
            extensions: [{ name: "airohq.dev/tenant", extension: "test" }],
          },
        },
      ],
      clusters: [{ name: "local", cluster: { server: "https://127.0.0.1:1" } }],
      users: [
        {
          name: "test",
          user: {
            exec: {
              apiVersion: "client.authentication.k8s.io/v1",
              command: "airo",
              args: ["credential"],
              interactiveMode: "Never",
            },
          },
        },
      ],
    }),
  );
  writeFileSync(
    join(home, "airo"),
    '#!/bin/sh\ntouch "$HOME/started"\nexit 1\n',
    { mode: 0o755 },
  );
  execFileSync(image, ["--appimage-extract"], { cwd: home, stdio: "ignore" });
  // Attach only to the renderer. The Electron main-process inspector blocks
  // quitAndInstall while it waits for its debugger to disconnect.
  const profile = join(home, "profile");
  const portFile = join(profile, "DevToolsActivePort");
  const app = spawn(
    join(home, "squashfs-root", "airo-desktop"),
    ["--remote-debugging-port=0", "--user-data-dir=" + profile],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        HOME: home,
        KUBECONFIG: kubeconfig,
        PATH: home + ":" + process.env.PATH,
        APPIMAGE: image,
        APPIMAGE_EXTRACT_AND_RUN: "1",
      },
    },
  );
  try {
    for (
      let i = 0;
      i < 100 && !existsSync(portFile) && app.exitCode === null;
      i++
    )
      await delay(200);
    const port = readFileSync(portFile, "utf8").split("\n")[0];
    const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port);
    const context = browser.contexts()[0];
    const page =
      context.pages()[0] ||
      (await context.waitForEvent("page", { timeout: 15000 }));
    page.setDefaultTimeout(90000);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Software updates");
    const channel = page.getByLabel("Update channel");
    assert.equal(await channel.inputValue(), "stable");
    await channel.selectOption("dev");
    await click("Later");
    await click("Update available");
    const state = () => page.evaluate(() => window.airo.update("state"));
    const { current, version } = await state();
    console.log("Offered", current, "->", version);
    assert.ok(version);
    const response = await fetch(
      `https://github.com/${process.env.GITHUB_REPOSITORY}/releases/download/v${version}/latest-linux.yml`,
    );
    assert.ok(response.ok);
    const hash = (await response.text()).match(/^sha512: (\S+)/m)[1];
    await click("Update now");
    await page
      .getByRole("button", { name: "Restart now" })
      .waitFor({ timeout: 180000 });
    assert.equal((await state()).status, "ready");
    if (existsSync(marker)) unlinkSync(marker);
    console.log("Download ready");
    const closed = once(app, "exit", { signal: AbortSignal.timeout(30000) });
    await click("Restart now");
    await closed;
    assert.equal(
      createHash("sha512").update(readFileSync(image)).digest("base64"),
      hash,
    );
    console.log("Installed AppImage matches the published SHA-512");
    for (let i = 0; i < 60 && !existsSync(marker); i++) await delay(500);
    assert.ok(existsSync(marker), "Updated app did not restart");
    console.log("Restart confirmed");
    // xvfb-run closes the restarted GUI when the test process exits.
  } finally {
    if (app.exitCode === null) app.kill();
  }
}
// The renderer connection may retain handles after the original browser exits.
smoke().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
