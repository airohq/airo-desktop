const { test } = require("node:test");
const { _electron: electron } = require("playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
test(
  "Electron workspace and chat",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "airo-fixture-"));
    const file = path.join(dir, "state.json");
    const cli = path.join(dir, "airo");
    fs.copyFileSync(path.join(__dirname, "fixture.cjs"), cli);
    fs.chmodSync(cli, 0o700);
    fs.writeFileSync(
      file,
      JSON.stringify({
        account: "alex.morgan+demo@example.com",
        tenant: "acme",
        project: "acme-development",
        options: {
          account: ["alex.morgan+demo@example.com", "alex@example.com"],
          tenant: ["acme", "beta"],
          project: ["acme-development", "acme-other"],
        },
        agents: {
          assistant: {
            systemPrompt:
              "## Role\n\nYou help the team understand their code and plan changes.\n\n## Workflow\n\n- Review open issues\n- Identify dependencies",
            modelConfig: { name: "sonnet-5.5" },
          },
          developer: {},
          reviewer: {},
          "adlc-github-airohq-connection-operator-security-auditor-42e34d": {},
          "adlc-github-airohq-airo-cli-dependency-updater-42e34d": {},
        },
        chat: [],
      }),
    );
    const launch = () =>
      electron.launch({
        args: ["--user-data-dir=" + path.join(dir, "profile"), "."],
        env: {
          ...process.env,
          PATH: dir + path.delimiter + process.env.PATH,
          AIRO_FIXTURE: file,
        },
      });
    let app = await launch();
    t.after(async () => {
      await app.close();
      fs.rmSync(dir, { recursive: true });
    });
    let p = await app.firstWindow();
    p.setDefaultTimeout(12000);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(
        false,
      );
    });
    p.on("pageerror", (e) => console.error(e));
    const button = (name) =>
      p.getByRole("button", { name, exact: true }).first();
    const click = (name) => button(name).click();
    const idle = async () => {
      await p.locator("main[aria-busy=false]").waitFor();
      assert.equal(
        await p
          .getByRole("alert")
          .allTextContents()
          .then((x) => x.join("")),
        "",
      );
    };
    async function checkSelection() {
      await p.getByRole("heading", { name: "Select an agent" }).waitFor();
      await idle();
      assert.equal(
        await p
          .locator(".settings,.composer,article,.row[aria-pressed=true]")
          .count(),
        0,
      );
    }
    const chooseAssistant = async () => {
      await p.locator('.row[title="assistant"]').click();
      await idle();
    };
    await checkSelection();
    assert.equal(
      await button("Switch project").innerText(),
      "acme-development",
    );
    assert.equal(await p.locator(".accounts").count(), 0);
    // Without a current account, even a populated account list needs an explicit choice.
    const unselected = JSON.parse(fs.readFileSync(file, "utf8"));
    unselected.account = "";
    fs.writeFileSync(file, JSON.stringify(unselected));
    await p.reload();
    await p.locator(".accounts").waitFor();
    assert.equal(await p.locator(".row").count(), 0);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-accounts.png", scale: "css" });
    await click("alex.morgan+demo@example.com");
    await checkSelection();
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-select.png", scale: "css" });
    await chooseAssistant();
    const bot = p.locator(".welcome");
    await bot.waitFor();
    await p.emulateMedia({ reducedMotion: "no-preference" });
    const bounds = await bot.boundingBox();
    const gaze = async (x, y) => {
      await p.mouse.move(
        bounds.x + bounds.width / 2 + x * 250,
        bounds.y + bounds.height / 2 + y * 230,
      );
      await p.waitForFunction(
        ([x, y]) => {
          const eye = document.querySelector(".welcome svg g[clip-path] g");
          const pos = eye.transform.baseVal.getItem(0).matrix;
          return (pos.e - 25.6) * x > 8 && (pos.f - 32) * y > 3;
        },
        [x, y],
        { timeout: 3000 },
      );
    };
    await gaze(-1, -1);
    await gaze(1, 1);
    await bot.click();
    await p.waitForSelector(".welcome svg circle", {
      state: "attached",
      timeout: 3000,
    });
    assert.match(
      await p.locator(".profile .interactive-bot").getAttribute("title"),
      /^Happy/,
    );
    await p.emulateMedia({ reducedMotion: "reduce" });
    for (const mood of [
      "Focused",
      "Surprised",
      "Sleepy",
      "Worried",
      "Wink",
      "Calm",
    ]) {
      await bot.press("Space");
      await p.locator('.welcome[title^="' + mood + '"]').waitFor();
    }
    const pose = await bot.innerHTML();
    await p.mouse.move(20, 20);
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    assert.equal(await bot.innerHTML(), pose);
    await p.mouse.click(340, 160);
    if (process.platform === "darwin")
      assert.deepEqual(
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].getWindowButtonPosition(),
        ),
        { x: 18, y: 21 },
      );
    for (const scheme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme: scheme });
      await p.locator(".welcome").waitFor();
      if (scheme === "dark")
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].setSize(990, 620),
        );
      if (process.env.AIRO_PREVIEW)
        await p.screenshot({
          path: "/tmp/airo-" + scheme + ".png",
          scale: "css",
          animations: "disabled",
        });
      assert.ok(
        await p
          .locator(".avatar")
          .first()
          .evaluate((img) => img.naturalWidth > 0),
      );
    }
    if (process.env.AIRO_PREVIEW) {
      await click("Agent settings");
      await p.getByLabel("Instruction").waitFor();
      await p.screenshot({ path: "/tmp/airo-editor.png", scale: "css" });
      await click("Back to chat");
    }
    const layout = () =>
      p
        .locator("aside header,section header,.composer,footer")
        .evaluateAll((nodes) =>
          nodes.map((el) => el.getBoundingClientRect().y),
        );
    const initial = await layout();
    assert.equal(
      await p.getByRole("button", { name: "Refresh workspace" }).count(),
      0,
    );
    await click("Search agents");
    const resourceName =
      "adlc-github-airohq-airo-cli-dependency-updater-42e34d";
    await p.getByPlaceholder("Search agents").fill(resourceName);
    assert.equal(await p.locator(".row-label").innerText(), resourceName);
    await p.locator(".row").click();
    await idle();
    assert.equal(await p.locator(".agent-pill span").innerText(), resourceName);
    assert.equal(
      await p.locator(".settings .profile h2").innerText(),
      resourceName,
    );
    await p.getByPlaceholder("Search agents").fill("assistant");
    assert.equal(await p.locator(".row").count(), 1);
    await p.getByPlaceholder("Search agents").press("Escape");
    await chooseAssistant();
    const tab = (name) => p.getByRole("tab", { name, exact: true }).click();
    assert.equal(
      await p
        .locator(".settings textarea,.settings input,.settings select")
        .count(),
      0,
    );
    await click("Close agent details");
    assert.equal(await p.locator(".settings").count(), 0);
    await button("Toggle agent details").hover();
    await p.waitForFunction(
      () =>
        getComputedStyle(document.querySelector(".detail-arrow")).opacity ===
        "1",
    );
    await click("Toggle agent details");
    await p.getByPlaceholder("Message assistant").fill("draft");
    await click("Agent settings");
    await tab("Knowledge");
    await tab("General");
    await click("Back to chat");
    assert.equal(
      await p.getByPlaceholder("Message assistant").inputValue(),
      "draft",
    );
    const updated = JSON.parse(fs.readFileSync(file, "utf8"));
    updated.agents.discovered = { systemPrompt: "Hello" };
    fs.writeFileSync(file, JSON.stringify(updated));
    await p.getByPlaceholder("Message assistant").fill("keep my draft");
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await p.locator('.row[title="discovered"]').waitFor();
    assert.equal(
      await p.getByPlaceholder("Message assistant").inputValue(),
      "keep my draft",
    );
    await p.getByPlaceholder("Message assistant").fill("");
    await p.locator(".list").hover();
    for (let i = 0; i < 4; i++) await p.mouse.wheel(0, -50);

    await p.locator(".progress").waitFor({ state: "attached" });
    assert.deepEqual(await layout(), initial);
    await idle();
    assert.deepEqual(await layout(), initial);
    await click("Account and tenant");
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({
        path: "/tmp/airo-menu.png",
        scale: "css",
        animations: "disabled",
      });
    await p
      .locator("#profile-nav input[type=file]")
      .setInputFiles(path.join(__dirname, "../docs/workspace.png"));
    await p.locator(".user-photo img").waitFor();
    await click("Remove photo");
    await p.locator(".user-photo img").waitFor({ state: "detached" });
    await p.keyboard.press("Escape");
    await p.locator(".row").filter({ hasText: "assistant" }).click();
    await idle();
    await click("Account and tenant");
    await click("Switch account…");
    await p.locator(".accounts").waitFor();
    assert.equal(await p.locator("aside").count(), 0);
    assert.equal(
      JSON.parse(fs.readFileSync(file, "utf8")).account,
      "alex.morgan+demo@example.com",
    );
    await click("alex@example.com");
    await checkSelection();
    assert.ok(
      (await button("Account and tenant").innerText()).includes(
        "alex@example.com",
      ),
    );
    for (const [kind, value] of [
      ["tenant", "beta"],
      ["project", "acme-other"],
    ]) {
      await chooseAssistant();
      const trigger =
        kind === "project" ? "Switch project" : "Account and tenant";
      await click(trigger);
      await p
        .getByRole("group", { name: kind, exact: true })
        .getByRole("button", { name: value, exact: true })
        .click();
      await checkSelection();
      assert.ok((await button(trigger).innerText()).includes(value));
    }
    for (const [tenant, remembered] of [
      ["acme", "acme-development"],
      ["beta", "acme-other"],
    ]) {
      await chooseAssistant();
      await click("Account and tenant");
      await click(tenant);
      await checkSelection();
      assert.equal(await button("Switch project").innerText(), remembered);
    }
    await click("Switch project");
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({
        path: "/tmp/airo-project.png",
        scale: "css",
        animations: "disabled",
      });
    await click("New project");
    await p.locator("dialog input").fill("beta-example");
    await click("Create");
    await idle();
    await checkSelection();
    assert.equal(await button("Switch project").innerText(), "beta-example");
    await click("New agent");
    await p.locator("dialog input").first().fill("demo");
    await p.locator("dialog textarea").fill("Be helpful");
    await click("Create");
    await idle();
    await click("Agent settings");
    const prompt = p.getByLabel("Instruction");
    assert.equal(await prompt.innerText(), "Be helpful");
    await click("Full page");
    assert.equal(await p.locator("main > aside").first().isVisible(), false);
    await prompt.focus();
    await prompt.press("ControlOrMeta+a");
    await prompt.press("Backspace");
    await prompt.pressSequentially("## Role");
    assert.equal(await prompt.locator("h2").innerText(), "Role");
    await prompt.press("Enter");
    await prompt.pressSequentially("Help the team plan their day.");
    await prompt.press("Enter");
    await prompt.pressSequentially("- Review meetings");
    assert.equal(await prompt.locator("li").count(), 1);
    await prompt.press("Enter");
    await prompt.press("Enter");
    await prompt.evaluate((el) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        "text/plain",
        "## Workflow\n\n**Important**\n\n- First line\n- Second line\n\n|A|B|\n|-|-|\n|1|2|\n",
      );
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    assert.equal(
      await prompt.locator("h2").count(),
      2,
      await prompt.innerHTML(),
    );
    assert.equal(await prompt.locator("strong").innerText(), "Important");
    assert.equal(await prompt.locator("li").count(), 3);
    assert.equal(await prompt.locator("td").count(), 2);
    if (process.env.AIRO_PREVIEW) {
      await p.emulateMedia({ colorScheme: "light" });
      await p.screenshot({ path: "/tmp/airo-md.png", scale: "css" });
    }
    await click("Exit full page");
    await p.getByRole("tab", { name: "General" }).press("ArrowRight");
    await p.getByPlaceholder("owner/repo@skill").fill("org/repo@pdf");
    await tab("General");
    assert.equal(await prompt.locator("h2").first().innerText(), "Role");
    const status = p.locator(".save-state");
    const pendingRow = p.locator(".editor li[aria-busy=true]");
    async function checkUpdate(label, name, add) {
      await pendingRow.waitFor();
      assert.equal(await status.innerText(), label);
      assert.equal(await pendingRow.locator("span").innerText(), name);
      assert.equal(
        await pendingRow.locator("small").innerText(),
        add ? "Adding…" : "Removing…",
      );
      assert.equal(await p.locator(".notice.progress").count(), 0);
    }
    assert.equal(await status.innerText(), "Save");
    await click("Save");
    assert.equal(await status.innerText(), "Saving instruction");
    await idle();
    const saved = JSON.parse(fs.readFileSync(file, "utf8")).agents.demo
      .systemPrompt;
    assert.match(saved, /^## Role\n/);
    assert.match(saved, /\*\*Important\*\*/);
    await tab("Knowledge");
    assert.equal(
      await p.getByPlaceholder("owner/repo@skill").inputValue(),
      "org/repo@pdf",
    );
    assert.equal(await status.innerText(), "Add skill");
    await click("Add");
    await checkUpdate("Saving skill", "pdf", true);
    await idle();
    assert.equal(await status.innerText(), "Saved");
    await click("Remove pdf");
    await checkUpdate("Removing skill", "pdf", false);
    await idle();
    assert.equal(await p.locator(".editor li").count(), 0);
    const source = p.getByLabel("Skill source");
    await source.fill("org/repo@missing");
    await click("Add skill");
    await checkUpdate("Saving skill", "missing", true);
    await p.getByRole("alert").waitFor();
    assert.equal(await source.inputValue(), "org/repo@missing");
    assert.equal(await p.locator(".editor li").count(), 0);
    await click("Dismiss");
    await source.fill("");
    await tab("Access");
    await p.getByLabel("Connect MCP").selectOption("github");
    await checkUpdate("Saving MCP", "github", true);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-saving.png", scale: "css" });
    await idle();
    assert.equal(await status.innerText(), "Saved");
    await click("Remove github");
    await checkUpdate("Removing MCP", "github", false);
    await idle();
    await click("Back to chat");
    await click("Agent settings");
    assert.equal(await prompt.locator("td").count(), 2);
    await click("Back to chat");
    assert.equal(
      await p.locator(".instruction-summary h2").first().innerText(),
      "Role",
    );
    for (const text of ["first", "second"]) {
      await p.getByPlaceholder("Message demo").fill(text);
      await click("Send");
      await idle();
      await p.getByText("Answer " + text, { exact: true }).waitFor();
    }
    const sessionList = p.locator("#sessions");
    const composeButtons = p.getByRole("button", {
      name: /^New (chat|session)$/,
    });
    assert.equal(await composeButtons.count(), 0);
    assert.equal(await sessionList.count(), 0);
    await click("Sessions");
    assert.equal(await p.locator(".settings").count(), 0);
    assert.equal(
      await sessionList.locator("[aria-current=true] span").innerText(),
      "first",
    );
    const newSession = sessionList.getByRole("button", { name: "New session" });
    assert.equal(await composeButtons.count(), 1);
    assert.equal(await newSession.innerText(), "");
    assert.equal(await sessionList.locator("header button").count(), 1);
    await newSession.click();
    assert.equal(await p.locator("article").count(), 0);
    assert.equal(await sessionList.locator("[aria-current=true]").count(), 0);
    await sessionList.locator(".session-list button").first().click();
    await idle();
    assert.equal(await p.locator("article").count(), 4);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-sessions.png", scale: "css" });
    await click("Sessions");
    assert.equal(await sessionList.count(), 0);
    assert.equal(await p.locator("article").count(), 4);
    await click("Agent settings");
    await click("Back to chat");
    await click("Sessions");
    assert.equal(
      await sessionList.locator("[aria-current=true] span").innerText(),
      "first",
    );
    await newSession.click();
    await click("Sessions");
    await p.getByPlaceholder("Message demo").fill("fail");
    await click("Send");
    await p.getByRole("alert").waitFor();
    assert.match(
      await p.getByRole("alert").innerText(),
      /Provider quota reached/,
    );
    await p.getByText("Saved failed turn", { exact: true }).waitFor();
    await click("Dismiss");
    await click("Switch project");
    await click("acme-other");
    await checkSelection();
    await p.locator('.row[title="demo"]').click();
    await idle();
    assert.equal(await p.locator("article").count(), 0);
    assert.equal(await sessionList.count(), 0);
    await click("Close agent details");
    await click("Sessions");
    await chooseAssistant();
    await p.locator("#sessions").waitFor();
    await app.close();
    app = await launch();
    p = await app.firstWindow();
    p.setDefaultTimeout(12000);
    await checkSelection();
    await chooseAssistant();
    await p.locator("#sessions").waitFor();
    assert.equal(await p.locator(".settings").count(), 0);
    assert.equal(await p.locator("article").count(), 0);
    await click("Sessions");
    assert.equal(await p.locator(".settings").count(), 0);
    await click("Toggle agent details");
    await p.reload();
    await checkSelection();
    await chooseAssistant();
    await p.locator(".settings").waitFor();
    assert.equal(await p.locator("#sessions").count(), 0);

    // Send synthetic updater events through the real sandboxed preload.
    const offer = () =>
      app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].webContents.send("update", {
          channel: "stable",
          automatic: true,
          current: "0.1.0",
          version: "0.2.0",
          status: "available",
        });
      });
    await offer();
    await click("Later");
    await button("Update available").waitFor();
    await p.reload();
    await checkSelection();
    await offer();
    await button("Update available").waitFor();
    assert.equal(await p.locator("dialog[open]").count(), 0);
    await click("Update available");
    await button("Update now").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog[open]").waitFor({ state: "detached" });
  },
);
