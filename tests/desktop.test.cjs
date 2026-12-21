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
    const kubeconfig = path.join(dir, "config");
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
          ...Object.fromEntries(
            Array.from({ length: 10 }, (_, i) => ["helper-" + i, {}]),
          ),
          "adlc-github-airohq-connection-operator-security-auditor-42e34d": {},
          "adlc-github-airohq-airo-cli-dependency-updater-42e34d": {},
        },
        triggers: [
          {
            metadata: { name: "slack-mention" },
            spec: {
              connectionRef: { name: "acme-slack" },
              target: { agentRef: { name: "assistant" } },
              filter: 'event.type == "mention"',
              reply: { mode: "thread" },
            },
            status: { conditions: [{ type: "Ready", status: "True" }] },
          },
          {
            metadata: { name: "build-failed" },
            spec: {
              connectionRef: { name: "acme-ci" },
              target: { agentRef: { name: "developer" } },
            },
          },
        ],
        chat: [],
      }),
    );
    const fixture = await require("./fixture.cjs").start(file, kubeconfig, t);
    const background = process.env.AIRO_TEST_VISIBLE !== "1";
    const launch = () =>
      electron.launch({
        args: ["--user-data-dir=" + path.join(dir, "profile"), "."],
        env: {
          ...process.env,
          AIRO_TEST_BACKGROUND: background ? "1" : "0",
          PATH: dir + path.delimiter + process.env.PATH,
          KUBECONFIG: kubeconfig,
        },
      });
    let app = await launch();
    if (process.env.CI) console.log("Electron launched");
    t.after(async () => {
      await app.close();
      fs.rmSync(dir, { recursive: true });
    });
    let p = await app.firstWindow({ timeout: 12000 });
    if (process.platform === "darwin") {
      assert.equal(await app.evaluate(({ app }) => app.dock.getBadge()), "DEV");
    }
    p.setDefaultTimeout(12000);
    // Native confirm() can show a hidden Electron window on macOS. Answer
    // just the expected prompt in the renderer when running in the background.
    async function answerConfirmation(page, accept, action) {
      if (!background) {
        const dialog = page
          .waitForEvent("dialog")
          .then((d) => (accept ? d.accept() : d.dismiss()));
        await Promise.all([dialog, action()]);
        return;
      }
      await page.evaluate((answer) => {
        const original = window.confirm;
        window.confirm = () => {
          window.confirm = original;
          return answer;
        };
        window.pendingConfirm = () => window.confirm !== original;
      }, accept);
      await action();
      await page.waitForFunction(() => !window.pendingConfirm());
      await page.evaluate(() => {
        delete window.pendingConfirm;
      });
    }
    async function checkBackground() {
      if (!background) return;
      assert.deepEqual(
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()
            .map((win) => ({
              title: win.getTitle(),
              visible: win.isVisible(),
              focused: win.isFocused(),
              focusable: process.platform === "darwin" && win.isFocusable(),
            }))
            .filter((win) => win.visible || win.focused || win.focusable),
        ),
        [],
      );
    }
    await checkBackground();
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
    await click("Account and tenant");
    const pendingWindow = app.waitForEvent("window", { timeout: 12000 });
    await click("Tenant settings…");
    const settings = await pendingWindow;
    settings.setDefaultTimeout(12000);
    const settingsButton = (name) =>
      settings.getByRole("button", { name, exact: true });
    const settingsClick = (name) => settingsButton(name).click();
    await settings
      .getByRole("navigation", { name: "Tenant settings" })
      .getByText("acme", { exact: true })
      .waitFor();
    await settings.getByText("No model providers yet").waitFor();
    assert.equal(await settingsButton("Refresh").count(), 0);
    await settingsClick("Add");
    await settings.getByLabel("Provider name").fill("demo");
    await settings.getByLabel("Provider type").selectOption("OpenAICompatible");
    await settings.getByLabel("HTTPS base URL").fill("https://example.com/v1");
    await settingsClick("Create");
    const menuAction = async (name, action) => {
      await settingsClick("Actions for " + name);
      await settings
        .getByRole("menuitem", { name: action, exact: true })
        .click();
    };
    const previewSettings = async (view) => {
      if (process.env.AIRO_PREVIEW)
        await settings.screenshot({
          path: "/tmp/airo-tenant-" + view + ".png",
          scale: "css",
        });
    };
    await settings.getByLabel("Search model providers").fill("demo");
    await settingsClick("acme-demo");
    await settings.keyboard.press("Escape");
    assert.equal(
      await settings.getByLabel("Search model providers").inputValue(),
      "demo",
    );
    await settingsClick("acme-demo");
    await menuAction("acme-demo", "Set API key");
    await settings.getByLabel("API key").fill("fixture-key");
    await settingsClick("Save");
    await settings.locator("dl").getByText("2", { exact: true }).waitFor();
    fixture.update("/apis/models.airohq.dev/v1alpha1/providers", (state) => {
      state.provider.status.modelCount = 3;
    });
    await settings.locator("dl").getByText("3", { exact: true }).waitFor();
    await previewSettings("detail");
    await menuAction("acme-demo", "Rotate key");
    assert.equal(await settings.getByLabel("API key").inputValue(), "");
    await settingsClick("Cancel");
    await settingsClick("Edit");
    await settings.getByLabel("HTTPS base URL").fill("https://example.com/v2");
    await settingsClick("Save");
    await settings.getByText("https://example.com/v2").waitFor();
    await settingsClick("Edit");
    fixture.update("/apis/models.airohq.dev/v1alpha1/providers", (state) => {
      state.provider.metadata.generation++;
      state.provider.spec.baseURL = "https://example.com/v3";
    });
    await settingsClick("Save");
    await settings.getByText(/Provider changed/).waitFor();
    await settingsClick("Cancel");
    await settings.getByText("https://example.com/v3").waitFor();
    await menuAction("acme-demo", "Delete");
    await settingsClick("Delete");
    await settings.getByText("No model providers yet").waitFor();
    await settingsClick("Connections");
    await settingsClick("Add");
    await settings.getByLabel("Connection name").fill("support");
    if (!background) await p.bringToFront();
    await click("Account and tenant");
    await click("Tenant settings…");
    if (!background) await settings.waitForFunction(() => document.hasFocus());
    await checkBackground();
    assert.equal(app.windows().length, 2);
    assert.equal(
      await settings.getByLabel("Connection name").inputValue(),
      "support",
    );
    await settings.getByLabel("Slack workspace ID").fill("T123");
    await settingsClick("Create");
    await settingsClick("acme-support");
    await settings.getByText("install.example.org").waitFor();
    await settingsClick("Actions for acme-support");
    await settings
      .getByRole("menuitem", { name: "Install", exact: true })
      .locator("svg.lucide-external-link")
      .waitFor();
    await settings.keyboard.press("Escape");
    await settings.getByRole("menu").waitFor({ state: "hidden" });
    fixture.update("/apis/airohq.dev/v1alpha1/connections", (state) => {
      state.connection.status = {
        account: { name: "Support" },
        conditions: [{ type: "Ready", status: "True" }],
      };
    });
    await settings.getByText("Support", { exact: true }).waitFor();
    await settingsClick("Edit");
    assert.equal(
      await settings.getByLabel("Slack workspace ID").inputValue(),
      "T123",
    );
    const connectorField = settings.getByRole("combobox", {
      name: "Connector",
    });
    assert.ok(await connectorField.isDisabled());
    assert.equal(await connectorField.inputValue(), "slack");
    await previewSettings("edit");
    await settings.getByLabel("Slack workspace ID").fill("T456");
    await settingsClick("Save");
    await settings.getByText("T456").waitFor();
    await settings
      .getByRole("navigation", { name: "Breadcrumb" })
      .getByText("Connections")
      .click();
    await settingsClick("acme-support");
    assert.equal(
      fixture.watching("/apis/models.airohq.dev/v1alpha1/providers"),
      false,
    );
    assert.equal(
      await settings.getByRole("button", { name: "Refresh" }).count(),
      0,
    );
    await menuAction("acme-support", "Delete");
    await settings.keyboard.press("Escape");
    await menuAction("acme-support", "Delete");
    await settingsClick("Delete");
    await settings.getByText("acme-slack", { exact: true }).waitFor();
    await settingsButton("acme-support").waitFor({ state: "detached" });
    fixture.update("/apis/airohq.dev/v1alpha1/connections", (state) => {
      state.connection = {
        metadata: {
          name: "acme-events",
          uid: "acme-events",
          generation: 1,
          resourceVersion: "1",
          labels: { "airohq.dev/tenant": "acme" },
        },
        spec: {
          connectorRef: { name: "ci" },
          cloudevents: { tokenSecretRef: { name: "events-token" } },
        },
      };
    });
    await settingsClick("acme-events");
    await settingsClick("Edit");
    assert.ok(await connectorField.isDisabled());
    assert.equal(await connectorField.inputValue(), "ci");
    const secret = settings.getByLabel("Token secret name");
    assert.equal(await secret.inputValue(), "events-token");
    await secret.fill("replacement-token");
    await answerConfirmation(settings, false, () =>
      settings.keyboard.press("Escape"),
    );
    assert.equal(await secret.inputValue(), "replacement-token");
    await settingsClick("Save");
    await settings.getByText("replacement-token").waitFor();
    await menuAction("acme-events", "Delete");
    await settingsClick("Delete");
    await settingsButton("acme-slack").waitFor();
    assert.equal(await settings.getByText("MCP").count(), 0);
    await checkBackground();
    await settings.close();
    if (process.env.CI) console.log("Tenant settings checks passed");
    const mcpPage = p.getByRole("region", { name: "MCP", exact: true });
    await click("MCP");
    const pageAction = async (name) => {
      const action = mcpPage
        .locator("header")
        .getByRole("button", { name, exact: true });
      await action.waitFor();
      const bounds = await action.boundingBox();
      const page = await mcpPage.boundingBox();
      assert.ok(
        bounds.y + bounds.height <= page.y + 56 &&
          page.x + page.width - bounds.x - bounds.width <= 24,
      );
    };
    await pageAction("Add");
    assert.equal(
      await button("Switch project").innerText(),
      "acme-development",
    );
    assert.equal(
      await mcpPage.locator("header").getByText("acme-development").count(),
      0,
    );
    await click("Add");
    await mcpPage.getByRole("heading", { name: "New MCP" }).waitFor();
    assert.equal(await mcpPage.getByText("Server details").count(), 0);
    const allowedResources = mcpPage.getByRole("textbox", {
      name: "Allowed resources",
      exact: true,
    });
    assert.match(
      await allowedResources.evaluate(
        (el) =>
          document.getElementById(el.getAttribute("aria-describedby"))
            .innerText,
      ),
      /Separate names with commas/,
    );
    await pageAction("Create");
    await mcpPage.getByLabel("MCP name").fill("issues");
    await mcpPage
      .getByRole("combobox", { name: "Connection" })
      .selectOption("acme-ci");
    const tool = (name) => mcpPage.getByRole("checkbox", { name, exact: true });
    const allTools = mcpPage.getByRole("radio", { name: "Allow all" });
    const selectedTools = mcpPage.getByRole("radio", {
      name: "Allow selected",
    });
    const searchTools = mcpPage.getByRole("searchbox", {
      name: "Search tools",
    });
    assert.ok(await selectedTools.isChecked());
    await click("Create");
    assert.match(
      await searchTools.evaluate((el) => el.validationMessage),
      /Select at least/,
    );
    const selectedBounds = await mcpPage.boundingBox();
    await allTools.check();
    assert.equal(await searchTools.count(), 0);
    assert.deepEqual(await mcpPage.boundingBox(), selectedBounds);
    await selectedTools.check();
    await tool("Select all").check();
    await mcpPage.getByText("44 of 44 selected").waitFor();
    assert.ok(await selectedTools.isChecked());
    await click("Details for add_issue_comment");
    await mcpPage
      .getByText("Add a comment to an issue or pull request in a repository.")
      .waitFor();
    if (process.env.AIRO_PREVIEW) {
      await p.emulateMedia({ colorScheme: "dark" });
      await mcpPage.screenshot({
        path: "/tmp/airo-mcp-tools.png",
        scale: "css",
      });
      await allTools.check();
      await mcpPage.screenshot({
        path: "/tmp/airo-mcp-all.png",
        scale: "css",
      });
      await selectedTools.check();
      await p.emulateMedia({ colorScheme: "light" });
    }
    await tool("Deselect all").uncheck();
    await tool("list").check();
    await searchTools.fill("Read an issue");
    assert.equal(await tool("list").count(), 0);
    await tool("Select matches (1)").check();
    assert.ok(await tool("read").isChecked());
    await tool("Deselect matches (1)").uncheck();
    await mcpPage.getByText("1 of 44 selected").waitFor();
    await tool("read").check();
    await allTools.check();
    await selectedTools.check();
    assert.ok(await tool("read").isChecked());
    await mcpPage.getByLabel("Allowed resources").fill("team/repo");
    await click("Create");
    await mcpPage.getByText("2 tools").waitFor();
    fixture.update(
      "/apis/mcp.airohq.dev/v1alpha1/namespaces/acme-development/mcps",
      (state) => {
        state.mcp.status = {
          conditions: [{ type: "Ready", status: "True" }],
          callers: { agents: true, people: false },
        };
      },
    );
    await mcpPage.getByText("Agents", { exact: true }).waitFor();
    assert.equal(await p.locator("dialog[open]").count(), 0);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-mcp-page.png", scale: "css" });
    const searchMcp = mcpPage.getByRole("searchbox");
    await searchMcp.fill("issues");
    assert.equal(await mcpPage.getByRole("row").count(), 2);
    await searchMcp.fill("missing");
    await mcpPage.getByText("No matches").waitFor();
    await searchMcp.fill("issues");
    const breadcrumb = mcpPage.getByRole("navigation", { name: "Breadcrumb" });
    await click("issues");
    await breadcrumb.getByText("issues", { exact: true }).waitFor();
    await mcpPage.getByText("team/repo").waitFor();
    await mcpPage.getByText("Agents", { exact: true }).waitFor();
    assert.equal(
      await mcpPage.getByRole("button", { name: "Refresh" }).count(),
      0,
    );
    await pageAction("Edit");
    assert.equal(await mcpPage.getByText("Allow selected").count(), 0);
    await click("Actions for issues");
    await p.getByRole("menuitem", { name: "Delete" }).waitFor();
    assert.equal(await p.getByRole("menuitem", { name: "Edit" }).count(), 0);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-mcp-detail.png", scale: "css" });
    await p.keyboard.press("Escape");
    await p.getByRole("menu").waitFor({ state: "detached" });
    await breadcrumb.getByRole("button", { name: "MCP" }).click();
    assert.equal(await searchMcp.inputValue(), "issues");
    await searchMcp.clear();
    await click("issues");
    await click("Edit");
    await pageAction("Save");
    assert.ok(await tool("list").isChecked());
    assert.ok(await tool("read").isChecked());
    assert.equal(await tool("write").isChecked(), false);
    await tool("list").uncheck();
    await searchTools.fill("custom_action");
    await click("Add by name");
    assert.ok(await tool("custom_action").isChecked());
    await answerConfirmation(p, false, () => click("Back to issues"));
    assert.ok(await tool("custom_action").isChecked());
    await tool("custom_action").uncheck();
    await click("Save");
    await mcpPage
      .getByRole("heading", { name: "issues", exact: true })
      .waitFor();
    await mcpPage.getByRole("heading", { name: /Enabled tools 1/ }).waitFor();
    await click("Actions for issues");
    await p.getByRole("menuitem", { name: "Delete" }).click();
    await pageAction("Delete");
    await click("Delete");
    await mcpPage.getByText("github", { exact: true }).waitFor();
    await button("issues").waitFor({ state: "detached" });
    await click("github");
    const connectionLink = mcpPage.getByRole("button", {
      name: "acme-ci",
      exact: true,
    });
    await connectionLink.locator("svg.lucide-external-link").waitFor();
    const openingConnection = app.waitForEvent("window", { timeout: 12000 });
    await connectionLink.click();
    const linked = await openingConnection;
    linked.setDefaultTimeout(12000);
    const linkedButton = (name) =>
      linked.getByRole("button", { name, exact: true });
    const linkedDetails = linked.getByRole("heading", {
      name: "acme-ci",
      exact: true,
    });
    await linkedDetails.waitFor();
    await linked.locator("dd").filter({ hasText: "ci" }).first().waitFor();
    await linkedButton("Model providers").click();
    await linkedButton("Add").click();
    const draftProvider = linked.getByLabel("Provider name");
    await draftProvider.fill("draft");
    if (!background) await p.bringToFront();
    await answerConfirmation(linked, false, () => connectionLink.click());
    await checkBackground();
    assert.equal(await draftProvider.inputValue(), "draft");
    await linkedButton("Cancel").click();
    if (!background) await p.bringToFront();
    await connectionLink.click();
    await linkedDetails.waitFor();
    assert.equal(app.windows().length, 2);
    await checkBackground();
    await linkedButton("Back to Connections").click();
    await linkedButton("acme-slack").waitFor();
    await linked.close();
    if (process.env.CI) console.log("MCP connection link checks passed");
    await mcpPage
      .getByRole("heading", { name: "github", exact: true })
      .waitFor();
    await click("Edit");
    assert.ok(await allTools.isChecked());
    await click("Cancel");
    await click("Back to MCP");
    await click("Back to workspace");
    await checkSelection();
    // Without a current account, even a populated account list needs an explicit choice.
    fixture.unselect();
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
    const list = p.locator("aside .list");
    const launchMcp = button("MCP");
    const position = await launchMcp.boundingBox();
    const heading = await list
      .getByRole("heading", { name: /^Agents/ })
      .boundingBox();
    assert.ok(
      position.y + position.height <= heading.y &&
        heading.y + heading.height <=
          (await list.locator(".row").first().boundingBox()).y,
    );
    assert.ok(
      position.y + position.height <=
        (await button("Account and tenant").boundingBox()).y,
    );
    const checkFades = (top, bottom) =>
      p.waitForFunction(
        ([top, bottom]) => {
          const style = getComputedStyle(document.querySelector("aside .list"));
          return (
            style.getPropertyValue("--fade-top") === top &&
            style.getPropertyValue("--fade-bottom") === bottom
          );
        },
        [top, bottom],
      );
    await checkFades("0px", "56px");
    // Align the bottom edge with a row and check that its label is in the fade.
    const labelInset = await list.evaluate((el) => {
      const row = el.querySelectorAll(".row")[3];
      const bounds = row.getBoundingClientRect();
      el.style.maxHeight =
        bounds.bottom - el.getBoundingClientRect().top + "px";
      const label = row.querySelector("strong").getBoundingClientRect();
      return el.getBoundingClientRect().bottom - (label.top + label.height / 2);
    });
    assert.ok(labelInset > 0 && labelInset < 56);
    await checkFades("0px", "56px");
    await list.evaluate((el) => {
      el.style.maxHeight = "";
      el.scrollTop = 200;
    });
    await checkFades("56px", "56px");
    assert.ok((await launchMcp.boundingBox()).y < position.y);
    await list.evaluate(
      (el) => (el.scrollTop = el.scrollHeight - el.clientHeight - 8),
    );
    await checkFades("56px", "56px");
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await checkFades("56px", "0px");
    await list.evaluate((el) => (el.scrollTop = 0));

    assert.equal(
      await p.getByRole("button", { name: "Refresh workspace" }).count(),
      0,
    );
    await click("Search agents");
    const resourceName =
      "adlc-github-airohq-airo-cli-dependency-updater-42e34d";
    await p.getByPlaceholder("Search agents").fill(resourceName);
    await checkFades("0px", "0px");
    assert.equal(await p.locator(".row-label").innerText(), resourceName);
    await p.locator(".row").click();
    await idle();
    assert.equal(await p.locator(".agent-pill span").innerText(), resourceName);
    assert.equal(
      await p.locator(".settings .profile h2").innerText(),
      resourceName,
    );
    await p.getByText("No triggers configured").waitFor();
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
    const triggers = p.locator(".triggers");
    assert.equal(await triggers.locator("summary").count(), 1);
    await triggers.getByText("Ready · acme-slack").waitFor();
    await triggers.getByText("slack-mention").click();
    await triggers.getByText('event.type == "mention"').waitFor();
    await triggers.getByText("thread").waitFor();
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
    await click("MCP");
    await mcpPage.getByText("github", { exact: true }).waitFor();
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-mcp-small.png", scale: "css" });
    await click("github");
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({
        path: "/tmp/airo-mcp-detail-small.png",
        scale: "css",
      });
    await mcpPage
      .locator(".mcp-body")
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await pageAction("Edit");
    await click("Edit");
    await selectedTools.check();
    await pageAction("Save");
    await p.waitForFunction(() => {
      const body = document.querySelector(".mcp-body");
      return body.scrollHeight <= body.clientHeight;
    });
    await answerConfirmation(p, true, () => p.keyboard.press("Escape"));
    await mcpPage
      .getByRole("heading", { name: "github", exact: true })
      .waitFor();
    await p.keyboard.press("Escape");
    await button("github").waitFor();
    await p.keyboard.press("Escape");
    await mcpPage.waitFor({ state: "detached" });
    assert.equal(
      await p.getByPlaceholder("Message assistant").inputValue(),
      "draft",
    );
    await click("Agent settings");
    await tab("Routines");
    await triggers.getByRole("heading", { name: /^Triggers/ }).waitFor();
    await triggers.getByText("slack-mention").waitFor();
    await click("Add");
    const modal = p.locator("dialog");
    await modal
      .locator(".dialog-header")
      .getByText("Agent · assistant")
      .waitFor();
    const submitCreate = modal.getByRole("button", {
      name: "Create",
      exact: true,
    });
    const submitAdd = modal.getByRole("button", { name: "Add", exact: true });
    await modal.getByLabel("Name").fill("slack-mention");
    await modal.getByLabel("Event").selectOption("dm");
    await modal.getByLabel("Replies").selectOption("channel");
    await submitCreate.click();
    await modal.getByText("Trigger already exists").waitFor();
    await modal.getByLabel("Name").fill("slack-dm");
    await submitCreate.click();
    await triggers.getByText("slack-dm").waitFor();
    await idle();
    await click("Add");
    await modal.getByLabel("Name").fill("ci-events");
    await modal
      .getByRole("combobox", { name: "Connection", exact: true })
      .selectOption("acme-ci");
    await modal
      .getByLabel("Event filter (CEL)")
      .fill('event.type == "build.failed"');
    await submitCreate.click();
    await triggers.getByText("ci-events").waitFor();
    await idle();
    await answerConfirmation(p, false, () => click("Remove ci-events"));
    await triggers.getByText("ci-events").waitFor();
    await answerConfirmation(p, true, () => click("Remove ci-events"));
    await idle();
    assert.equal(await triggers.getByText("ci-events").count(), 0);
    await tab("Knowledge");
    await tab("General");
    await click("Back to chat");
    assert.equal(
      await p.getByPlaceholder("Message assistant").inputValue(),
      "draft",
    );
    assert.equal(await p.locator(".settings .summary button").count(), 0);
    await triggers.getByText("slack-dm").waitFor();
    const updated = JSON.parse(fs.readFileSync(file, "utf8"));
    updated.triggers[1].spec.target.agentRef.name = "assistant";
    updated.agents.discovered = { systemPrompt: "Hello" };
    fs.writeFileSync(file, JSON.stringify(updated));
    await p.getByPlaceholder("Message assistant").fill("keep my draft");
    fixture.change();
    await p.locator('.row[title="discovered"]').waitFor();
    await triggers.getByText("build-failed").waitFor();
    fs.writeFileSync(file, JSON.stringify({ ...updated, triggers: null }));
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await triggers.getByText("Couldn’t load triggers").waitFor();
    fs.writeFileSync(file, JSON.stringify(updated));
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
    await p.keyboard.press("Escape");
    await p.locator(".row").filter({ hasText: "assistant" }).click();
    await idle();
    await click("Account and tenant");
    await click("Switch account…");
    await p.locator(".accounts").waitFor();
    assert.equal(await p.locator("aside").count(), 0);
    assert.equal(
      require("yaml").parse(fs.readFileSync(kubeconfig, "utf8"))[
        "current-context"
      ],
      "alex.morgan+demo@example.com/acme",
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
    await modal.locator(".dialog-header").getByText("Tenant · beta").waitFor();
    await p.locator("dialog input").fill("beta-example");
    await click("Create");
    await idle();
    await checkSelection();
    assert.equal(await button("Switch project").innerText(), "beta-example");
    await click("New agent");
    await modal
      .locator(".dialog-header")
      .getByText("beta-example", { exact: true })
      .waitFor();
    await p.locator("dialog input").first().fill("demo");
    if (process.env.AIRO_PREVIEW)
      await modal.screenshot({
        path: "/tmp/airo-agent-create.png",
        scale: "css",
      });
    await p.locator("dialog textarea").fill("Be helpful");
    assert.ok(await modal.getByRole("radio", { name: /Codex/ }).isChecked());
    await modal.getByRole("radio", { name: /Claude Code/ }).check();
    await modal.getByLabel("Provider").selectOption("Anthropic");
    if (process.env.AIRO_PREVIEW)
      await modal.screenshot({ path: "/tmp/airo-harness.png", scale: "css" });
    await click("Create");
    await idle();
    await click("Agent settings");
    const prompt = p.getByLabel("Instruction");
    assert.equal(await prompt.innerText(), "Be helpful");
    assert.equal(await p.getByRole("radio").count(), 0);
    await tab("Runtime");
    assert.equal(await prompt.count(), 0);
    const provider = p.locator(".editor").getByLabel("Provider");
    const model = p
      .locator(".editor")
      .getByRole("combobox", { name: "Model", exact: true });
    assert.equal(await provider.inputValue(), "Anthropic");
    assert.equal(await model.inputValue(), "fast");
    assert.ok(await p.getByRole("radio", { name: /Claude Code/ }).isChecked());
    await p.getByRole("radio", { name: /Codex/ }).check();
    assert.ok(await button("Save").isDisabled());
    await provider.selectOption("OpenAI");
    await tab("General");
    await prompt.fill("Temporary edit");
    await tab("Runtime");
    const toolbar = p.locator(".editor .page-toolbar");
    await toolbar.getByRole("button", { name: "Save", exact: true }).waitFor();
    await toolbar.getByRole("button", { name: "Cancel" }).click();
    await p.getByPlaceholder("Message demo").waitFor();
    await click("Agent settings");
    assert.equal(await prompt.innerText(), "Be helpful");
    await tab("Runtime");
    assert.ok(await p.getByRole("radio", { name: /Claude Code/ }).isChecked());
    assert.equal(await provider.inputValue(), "Anthropic");
    assert.equal(await model.inputValue(), "fast");
    assert.equal(
      await toolbar.getByRole("button", { name: "Cancel" }).count(),
      0,
    );
    await p.getByRole("radio", { name: /Codex/ }).check();
    await provider.selectOption("OpenAI");
    assert.deepEqual(await model.locator("option").allTextContents(), [
      "gpt-large · large",
      "gpt-mini · mini",
    ]);
    await model.selectOption("mini");
    await click("Save");
    await idle();
    assert.equal(
      JSON.parse(fs.readFileSync(file, "utf8")).harnesses.demo,
      "codex",
    );
    assert.ok(await p.getByRole("radio", { name: /Codex/ }).isChecked());
    assert.equal(
      JSON.parse(fs.readFileSync(file, "utf8")).agents.demo.modelConfig.name,
      "mini",
    );
    await tab("General");
    assert.equal(await prompt.innerText(), "Be helpful");
    const instructionHeading = p.locator(".instruction-heading");
    await instructionHeading.getByRole("button", { name: "Full page" }).click();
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
    await toolbar.getByRole("button", { name: "Cancel" }).waitFor();
    await instructionHeading
      .getByRole("button", { name: "Exit full page" })
      .click();
    await click("Actions for demo");
    const disabledExport = p.getByRole("menuitem", {
      name: "Export",
      exact: true,
    });
    assert.ok(await disabledExport.isDisabled());
    await p.keyboard.press("Escape");
    await disabledExport.waitFor({ state: "hidden" });
    await p.getByRole("tab", { name: "General" }).press("ArrowRight");
    assert.equal(await model.inputValue(), "mini");
    await p.getByRole("tab", { name: "Runtime" }).press("ArrowRight");
    assert.equal(await button("Add").isDisabled(), true);
    await tab("General");
    assert.equal(await prompt.locator("h2").first().innerText(), "Role");
    const status = p.locator(".save-state");
    const pendingRow = p.locator(".editor li[aria-busy=true]");
    async function checkRemoval(label, name) {
      await pendingRow.waitFor();
      assert.equal(await status.innerText(), label);
      assert.equal(await pendingRow.locator("span").innerText(), name);
      assert.equal(await pendingRow.locator("small").innerText(), "Removing…");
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
    assert.equal(await p.getByLabel("Skill source").count(), 0);
    await click("Add");
    const source = modal.getByLabel("Skill source");
    await source.fill("org/repo/pdf@" + "a".repeat(40));
    await submitAdd.click();
    await modal.getByText("Adding skill").waitFor();
    await idle();
    assert.equal(await status.innerText(), "Saved");
    await click("Remove pdf");
    await checkRemoval("Removing skill", "pdf");
    await idle();
    assert.equal(await p.locator(".editor li").count(), 0);
    await click("Add");
    await source.fill("invalid");
    await submitAdd.click();
    await p.getByRole("alert").waitFor();
    assert.equal(await source.inputValue(), "invalid");
    assert.equal(await p.locator(".editor li").count(), 0);
    await click("Dismiss");
    await click("Cancel");
    await tab("Access");
    assert.equal(await p.locator(".editor select").count(), 0);
    await click("Add");
    await modal.getByRole("combobox").selectOption("github");
    await click("Cancel");
    assert.equal(await button("Remove github").count(), 0);
    await click("Add");
    await modal.getByRole("combobox").selectOption("github");
    const editTools = button("Edit tools for github");
    const selectedPolicy = modal.getByRole("radio", { name: "Allow selected" });
    const allPolicy = modal.getByRole("radio", { name: "Allow all" });
    await allPolicy.waitFor();
    if (process.env.AIRO_MCP_PREVIEW) {
      const path = "/apis/mcp.airohq.dev/v1alpha1/namespaces/beta-example/mcps";
      fixture.update(path, (state) => {
        state.betaTools = [
          "add_issue_comment",
          "create_branch",
          "create_issue",
          "delete_file",
          "get_commit",
          "issue_read",
          "list_issues",
          "list_pull_requests",
          "search_code",
        ].map((name) => ({ name }));
        state.githubTools = ["get_commit", "issue_read", "list_issues"];
      });
      const preview = async (name) => {
        const bounds = await modal.boundingBox();
        await p.screenshot({
          path: "release/" + name + ".png",
          scale: "css",
          clip: {
            x: bounds.x - 24,
            y: bounds.y - 24,
            width: bounds.width + 48,
            height: bounds.height + 48,
          },
        });
      };
      await modal.getByText("3 of 9 allowed").waitFor();
      await p.emulateMedia({ colorScheme: "light" });
      await preview("allow-all");
      await selectedPolicy.check();
      await modal
        .getByRole("checkbox", { name: "issue_read", exact: true })
        .check();
      await modal
        .getByRole("checkbox", { name: "list_issues", exact: true })
        .check();
      await preview("allow-selected");
      await p.emulateMedia({ colorScheme: "dark" });
      await preview("allow-selected-dark");
      await p.emulateMedia({ colorScheme: "light" });
      await click("Cancel");
      fixture.update(path, (state) => {
        delete state.betaTools;
        delete state.githubTools;
      });
      await click("Add");
      await modal.getByRole("combobox").selectOption("github");
      await allPolicy.waitFor();
    }
    assert.ok(await allPolicy.isChecked());
    await selectedPolicy.check();
    await submitAdd.click();
    assert.ok(
      await modal.getByRole("searchbox").evaluate((el) => !el.validity.valid),
    );
    await modal.getByRole("checkbox", { name: "build", exact: true }).check();
    await submitAdd.click();
    await modal.getByText("Adding MCP").waitFor();
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-saving.png", scale: "css" });
    await idle();
    assert.equal(await status.innerText(), "Saved");
    await click("Add");
    assert.equal(await submitAdd.isDisabled(), true);
    await click("Cancel");
    const agentMcp = () =>
      JSON.parse(fs.readFileSync(file, "utf8")).agents.demo.tools[0].mcp;
    assert.deepEqual(agentMcp().tools, ["build"]);
    await editTools.click();
    await selectedPolicy.waitFor();
    assert.ok(await selectedPolicy.isChecked());
    const changeTools = (tools) =>
      fixture.update(
        "/apis/mcp.airohq.dev/v1alpha1/namespaces/beta-example/mcps",
        (state) => {
          state.githubTools = tools;
        },
      );
    changeTools(["lint"]);
    await modal.getByText("Disabled by MCP").waitFor();
    assert.equal(await modal.getByText(/^Agent ·/).count(), 0);
    assert.equal(
      await modal
        .locator(".tool-rows input")
        .first()
        .getAttribute("aria-label"),
      "lint",
    );
    const buildTool = modal.getByRole("checkbox", {
      name: "build",
      exact: true,
    });
    const lintTool = modal.getByRole("checkbox", { name: "lint", exact: true });
    assert.ok(await buildTool.isDisabled());
    await allPolicy.check();
    assert.ok(await buildTool.isDisabled());
    assert.equal(await buildTool.isChecked(), false);
    assert.ok(await lintTool.isChecked());
    assert.ok(await lintTool.isDisabled());
    await modal.getByText("1 of 2 allowed").waitFor();
    await selectedPolicy.check();
    assert.ok(
      await modal
        .getByRole("checkbox", { name: "build", exact: true })
        .isChecked(),
    );
    await modal.getByRole("checkbox", { name: "Select all" }).check();
    assert.ok(await lintTool.isChecked());
    const saveTools = modal.getByRole("button", { name: "Save", exact: true });
    await saveTools.click();
    await idle();
    assert.deepEqual(agentMcp().tools, ["build", "lint"]);
    await editTools.click();
    await allPolicy.check();
    await saveTools.click();
    await idle();
    assert.equal(agentMcp().tools, undefined);
    changeTools(undefined);
    const openAttached = async () => {
      await click("github");
      await breadcrumb.getByText("github", { exact: true }).waitFor();
      await button("Actions for github").waitFor();
      await mcpPage.getByText("beta-ci", { exact: true }).waitFor();
      await mcpPage.getByText("build", { exact: true }).waitFor();
      assert.equal(await mcpPage.getByRole("status").count(), 0);
      await click("Back to demo");
      await mcpPage.waitFor({ state: "detached" });
      assert.ok(
        await button("github").evaluate((el) => document.activeElement === el),
      );
    };
    await openAttached();
    await p.getByRole("tabpanel", { name: "Access" }).waitFor();
    await click("Back to chat");
    await openAttached();
    await click("Agent settings");
    await tab("Access");
    await click("Remove github");
    await checkRemoval("Removing MCP", "github");
    await idle();
    await click("Back to chat");
    await click("Agent settings");
    assert.equal(await prompt.locator("td").count(), 2);
    await click("Back to chat");
    assert.equal(
      await p.locator(".instruction-summary h2").first().innerText(),
      "Role",
    );
    await p
      .locator(".settings")
      .getByRole("heading", { name: "Runtime" })
      .waitFor();
    assert.deepEqual(await p.locator(".runtime-summary dd").allTextContents(), [
      "codex",
      "mini",
    ]);
    for (const text of ["first", "**second**"]) {
      const input = p.getByPlaceholder("Message demo");
      if (text === "first") {
        await input.fill(text);
      } else {
        assert.equal(await input.inputValue(), text);
        await click("Preview Markdown");
        const preview = p.getByRole("region", { name: "Markdown preview" });
        assert.equal(await preview.locator("strong").innerText(), "second");
        assert.equal(await input.inputValue(), text);
        // Markdown hard breaks and typed newlines should each advance one line.
        await input.fill(
          "First line  \nSecond line\nThird line\n\nNext stanza",
        );
        const lines = preview.locator("p");
        await lines.nth(1).waitFor();
        assert.equal(
          await lines
            .first()
            .evaluate((p) =>
              Math.round(
                p.getBoundingClientRect().height /
                  parseFloat(getComputedStyle(p).lineHeight),
              ),
            ),
          3,
        );
        await input.fill(text);
      }
      if (text === "first") await click("Send");
      else await p.keyboard.press("Enter");
      if (text === "first") {
        const status = p.locator(".transcript").getByRole("status");
        await status.filter({ hasText: "Thinking…" }).waitFor();
        assert.equal(
          await p.locator(".notice.progress, .composer .avatar").count(),
          0,
        );
        await button("Stop response").waitFor();
        assert.equal(await input.evaluate((el) => el.matches(":focus")), true);
        await p.keyboard.type("**second**");
        await p.keyboard.press("Enter");
        await p.locator(".thought summary").waitFor();
        assert.equal(
          await p.locator(".thought .markdown").textContent(),
          "Checking sources",
        );
        await status.filter({ hasText: /^Using search…$/ }).waitFor();
        await p
          .locator("article strong")
          .filter({ hasText: /^Answer$/ })
          .waitFor();
        assert.equal(await status.innerText(), "Writing…");
      }
      await idle();
      assert.equal(await input.evaluate((el) => el.matches(":focus")), true);
      assert.equal(await p.locator(".transcript [role=status]").count(), 0);
      const answer = p.locator("article").last();
      assert.equal(
        await answer.locator(":scope > .markdown").innerText(),
        "Answer " + text.replaceAll("**", ""),
      );
      assert.equal(
        await answer.locator("strong").first().innerText(),
        "Answer",
      );
    }
    assert.equal(await p.locator(".mine strong").innerText(), "second");
    assert.equal(await p.locator(".draft-preview").count(), 0);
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
    assert.equal(await p.locator("article strong").count(), 4);
    if (process.env.AIRO_PREVIEW)
      await p.screenshot({ path: "/tmp/airo-sessions.png", scale: "css" });
    const stopTurn = sessionList.getByRole("button", {
      name: /^Stop turn for/,
    });
    assert.equal(await stopTurn.count(), 1);
    await answerConfirmation(p, false, () => stopTurn.click());
    await sessionList.getByText(/working ·/).waitFor();
    await answerConfirmation(p, true, () => stopTurn.click());
    await idle();
    await sessionList.getByText(/canceled ·/).waitFor();
    assert.equal(await stopTurn.count(), 0);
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
    await p.getByPlaceholder("Message demo").fill("stop");
    await click("Send");
    await p.getByText("Using waiting…").waitFor();
    await click("Stop response");
    await p.getByRole("alert").waitFor();
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).canceled, true);
    await click("Dismiss");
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
    await checkBackground();
    await app.close();
    app = await launch();
    p = await app.firstWindow({ timeout: 12000 });
    await checkBackground();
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

    await click("Agent settings");
    const exported = path.join(dir, "assistant.agent.yaml");
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, exported);
    const exportItem = p.getByRole("menuitem", { name: "Export", exact: true });
    await click("Actions for assistant");
    await exportItem.waitFor();
    assert.equal(await p.getByRole("menuitem", { name: "Delete" }).count(), 0);
    await p.keyboard.press("Escape");
    await exportItem.waitFor({ state: "hidden" });
    await click("Actions for assistant");
    await exportItem.click();
    await idle();
    const yaml = fs.readFileSync(exported, "utf8");
    assert.match(yaml, /^kind: Agent$/m);
    const manifest = require("yaml").parse(yaml);
    assert.deepEqual(manifest.metadata, { name: "assistant" });
    assert.equal(manifest.status, undefined);
    assert.equal(manifest.spec.harnessRef.name, "claude");
    assert.equal(manifest.spec.template.inline.modelConfig.name, "sonnet-5.5");
    await click("Back to chat");
    const importFile = (filePath) =>
      app.evaluate(({ dialog, Menu }, path) => {
        const file = Menu.getApplicationMenu().items.find(
          (item) => item.role?.toLowerCase() === "filemenu",
        );
        const item = file.submenu.items.find(
          (entry) => entry.label === "Import…",
        );
        if (!item.enabled) throw Error("Import is disabled");
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [path],
        });
        item.click();
      }, filePath);
    assert.equal(await button("Import agent").count(), 0);
    const broken = path.join(dir, "broken.json");
    fs.writeFileSync(broken, "{");
    await importFile(broken);
    await p.getByText(/Invalid JSON/).waitFor();
    await click("Dismiss");
    const withTools = structuredClone(manifest);
    withTools.spec.template.inline.tools = [
      { mcp: { server: { name: "private-server" } } },
    ];
    const toolsFile = path.join(dir, "tools.json");
    fs.writeFileSync(toolsFile, JSON.stringify(withTools));
    await importFile(toolsFile);
    await p.getByText(/MCP servers not listed.*private-server/).waitFor();
    await click("Cancel");
    await importFile(exported);
    await p.getByText("This name is taken.", { exact: false }).waitFor();
    assert.ok(await button("Import").isDisabled());
    await p.locator("dialog input").fill("assistant-copy");
    await click("Import");
    await idle();
    await p.locator('.row[title="assistant-copy"]').waitFor();
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).createdAgent, {
      ...manifest,
      metadata: { name: "assistant-copy" },
    });

    // Send synthetic updater events through the real sandboxed preload.
    const sendUpdate = (status) =>
      app.evaluate(({ BrowserWindow }, status) => {
        BrowserWindow.getAllWindows()[0].webContents.send("update", {
          channel: "stable",
          automatic: true,
          current: "0.1.0",
          version: status === "current" ? undefined : "0.2.0",
          status,
        });
      }, status);
    const indicator = () =>
      button("Account and tenant").locator(".update-icon");
    await sendUpdate("current");
    await click("Account and tenant");
    assert.equal(
      await button("Account and tenant").locator(":scope > svg").count(),
      0,
    );
    assert.equal(
      await p
        .locator("aside")
        .getByRole("button", { name: /Software updates|Update Airo/ })
        .count(),
      0,
    );
    await p.keyboard.press("Escape");
    await sendUpdate("available");
    assert.equal(await p.locator("dialog[open] .dialog-scope").count(), 0);
    await click("Later");
    await indicator().waitFor();
    await p.reload();
    await checkSelection();
    await sendUpdate("available");
    await indicator().waitFor();
    assert.equal(await p.locator("dialog[open]").count(), 0);
    await click("Account and tenant");
    await click("Update Airo…");
    await p.locator("#profile-nav").waitFor({ state: "hidden" });
    await button("Update now").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog[open]").waitFor({ state: "detached" });
    await sendUpdate("current");
    await indicator().waitFor({ state: "detached" });
    await click("Account and tenant");
    assert.equal(await button("Update Airo…").count(), 0);
  },
);
