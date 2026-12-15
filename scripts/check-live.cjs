const { _electron } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
async function check() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "airo-live-"));
  let app;
  try {
    const executablePath = process.argv[2];
    app = await _electron.launch({
      executablePath,
      args: ["--user-data-dir=" + profile, ...(executablePath ? [] : ["."])],
    });
    const p = await app.firstWindow();
    p.setDefaultTimeout(25000);
    const name = process.env.AIRO_CHECK_AGENT;
    await p.getByRole("heading", { name: "Select an agent" }).waitFor();
    await p.locator(".row").first().waitFor();
    console.log("Visible agents:", await p.locator(".row").count());
    if (name) {
      await p.getByRole("button", { name: "Search agents" }).click();
      await p.getByPlaceholder("Search agents").fill(name);
      await p.locator(".row").filter({ hasText: name }).first().click();
      await p.locator("main:not([inert])").waitFor();
      await p.getByRole("button", { name: "Agent settings" }).click();
      assert.ok(await p.getByLabel("Instruction").innerText());
      await p.getByRole("tab", { name: "Access" }).click();
      await p.getByRole("button", { name: "Add MCP server" }).waitFor();
      await p.getByRole("button", { name: "Search agents" }).click();
      await p.getByRole("tab", { name: "Knowledge" }).click();
      await p.getByRole("button", { name: "Add skill" }).waitFor();
      await p.getByRole("button", { name: "Back to chat" }).click();
      await p.getByRole("button", { name: "Sessions", exact: true }).click();
      const history = p.locator(".session-list button");
      if (await history.count()) {
        await history.first().click();
        await p.locator("article").first().waitFor();
        console.log(
          "Reopened saved session with",
          await p.locator("article").count(),
          "messages",
        );
      }
    }
    assert.equal(await p.getByRole("alert").count(), 0);
    console.log("Live read-only checks passed");
  } finally {
    await app?.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
