// Run on a disposable Linux runner. The updater replaces this copy in place.
const { _electron } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  existsSync,
  unlinkSync,
} = require("node:fs");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

async function smoke() {
  const temp = process.env.RUNNER_TEMP;
  const image = join(temp, "Airo.AppImage");
  const home = mkdtempSync(join(temp, "smoke-"));
  const marker = join(home, "started");
  // Airo invokes the CLI when restoring the account on every launch.
  writeFileSync(
    join(home, "airo"),
    '#!/bin/sh\ntouch "$HOME/started"\nexit 1\n',
    { mode: 0o755 },
  );
  execFileSync(image, ["--appimage-extract"], { cwd: home, stdio: "ignore" });
  const app = await _electron.launch({
    executablePath: join(home, "squashfs-root", "airo-desktop"),
    env: {
      ...process.env,
      HOME: home,
      PATH: home + ":" + process.env.PATH,
      APPIMAGE: image,
      APPIMAGE_EXTRACT_AND_RUN: "1",
    },
  });
  app.process().stderr.on("data", (data) => process.stderr.write(data));
  try {
    const page = await app.firstWindow();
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
    unlinkSync(marker);
    const closed = app.waitForEvent("close", { timeout: 60000 });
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
  } finally {
    await app.close().catch(() => {});
  }
}
smoke().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
