# Airo Desktop

A desktop agent builder using Electron, React, TypeScript, Tailwind CSS and the shadcn/ui Button. Electron main talks directly to Kubernetes and the A2A 1.0 gateway. A sandboxed renderer calls a small preload API. See [DESIGN.md](DESIGN.md) for the architecture.

## Run

Install Node.js 24 or newer and the Airo CLI for login and kubeconfig credential refresh. Run `airo login` in Terminal before first use.

```sh
npm ci
npm start
```

On macOS, `npm start` and local packages built without `AIRO_RELEASE_REPO` show a **DEV** badge on the Airo Dock icon.

- To try the tenant settings window with disposable data, run `npm run build && node scripts/preview-tenant.cjs`. Quit the preview to discard changes. The test server accepts specific sample values. For example, add a Slack connection named `support` with workspace ID `T123`. Use only dummy credentials.
- `npm run build` type-checks TypeScript and builds the local renderer.
- `npm run package` produces an unpacked desktop app for the current host under `release/`. The macOS build is for local use, without Developer ID signing or notarization.
- `npm test` launches Electron with a temporary kubeconfig and local Kubernetes and A2A fixtures on macOS and Linux. It exercises switching, project and agent creation, Markdown instruction edits, skills, MCPs, chat continuation and session history. Test windows stay hidden by default. Run `AIRO_TEST_VISIBLE=1 npm test` to watch the UI tests.
- After building, `node scripts/check-live.cjs` checks the current project's agent list via the current kubeconfig. Optionally set `AIRO_CHECK_AGENT` to an inline agent with an instruction to inspect its settings and open its most recent session. Pass a packaged executable path as the first argument to test that build.

The app finds `airo` on PATH and checks the standard Homebrew directories on macOS. Launch from a terminal to inherit a custom KUBECONFIG.

## Working in Airo

Airo opens the current CLI account, tenant and project from kubeconfig on launch. If no account is selected, choose one on the landing page. Use the profile menu at the bottom of the sidebar to change tenants or choose **Switch account…** to return to the landing page. This leaves CLI sign-ins intact. To add an account, use `airo login` in Terminal before launching the app.

Desktop restores the last tenant and project for the chosen account. Each tenant remembers its project through the namespace in kubeconfig. Switching account, tenant or project clears the active agent and conversation.

The avatar shows your account initials. Use the project menu above the agent list to switch projects. Switching also updates the CLI and kubectl selection. Kubernetes watches keep agents, triggers, model providers, connections and MCPs up to date. Desktop also refreshes on window focus. To reload the entire workspace after switching in another terminal, pull down from the top of the agent list with the trackpad or scroll wheel. Use **New project** in the project menu to create and select a project. New projects may take a few minutes to provision.

### Tenant model providers

Open **Account and tenant** at the bottom of the sidebar and choose **Tenant settings…** → **Model providers**. Settings open in a separate window. Check the tenant and account in its sidebar before making changes. You can keep it open while working across projects. Switching tenants or accounts closes it and discards unfinished forms. Providers are shared across its projects, even when no project is selected.

Choose **Add**, enter a name and select a type. OpenAI-compatible providers require an HTTPS base URL including the version path. Airo prefixes the name with the tenant. Select a row to view its details. Choose **Edit** to change the provider type or endpoint and **Save** to apply the change across the tenant. Use **⋯** for **Set API key**, **Rotate key** or **Delete**. Readiness and the discovered model count update automatically. **Rotate key** replaces the shared key. Deleting a provider can interrupt agents across the tenant.

Desktop submits keys directly to the cluster through the CredentialSubmission API.

### Project agents

Click the + button beside search, enter a name and instructions, and optionally specify a harness and model. The project defaults apply when available. Click the agent name in the chat header to toggle the read-only details panel. The gear opens [Agent settings](docs/agent-settings.png). Choose **Back to chat** to return to your conversation and draft. External templates are read-only.

In **Runtime**, choose a harness and a compatible **Provider** and **Model**, then click **Save**. Each choice uses a model configuration from the current project. You can also choose a model when creating an agent or keep the project default.

In settings, choose **Add** under **Knowledge** for skills, **Access** for MCPs or **Routines** for triggers. Choose **Add** to attach a skill or an MCP. For a new trigger, complete the form and choose **Create**. Use the trash icon beside an item to remove it. Removing a trigger deletes it from the project after confirmation.

For triggers, enter a unique name, select a connection, choose an event preset or write a custom CEL filter, and choose where replies go. Expand a trigger in settings or the read-only details panel to see its event filter, allowed senders and reply mode. Triggers refresh with the agent list.

In [Instruction](docs/instruction-preview.png), type `##` followed by a space for a heading or `-` followed by a space for a bullet. Tiptap formats the text in place. Use **Full page** beside **Instruction** to hide the navigation and press Escape to bring it back. Save with ⌘S on Mac or Ctrl+S elsewhere before changing skills or MCP connections. Airo saves the Markdown source. **Cancel** discards unsaved runtime and instruction edits and returns to chat.

Changes to skills, MCPs and triggers save immediately. The dialog shows progress while adding an item. When removing an item, its row shows **Removing…** until the list refreshes.

Press Enter to send, Shift+Enter for a line break. Selecting an agent starts a fresh chat. Click the history icon to open the [Sessions list](docs/sessions.png) between the agents and chat. Select a conversation to resume it or click the compose icon beside **Sessions** to start a new one. Click the history icon again to close the list and keep your chat open. Airo remembers the Sessions and agent details panels across agents and restarts on this device. On narrow windows, Sessions temporarily hides agent details. Replies stream into the transcript. Expand **Thinking summary** when the provider supplies one. Use the eye button for a live Markdown preview.

In the Sessions list, **Stop turn** asks the agent to cancel the latest unfinished turn and keeps the conversation.

**Stop response** requests cancellation when the gateway has assigned a task ID. Before that, or for other operations, **Stop waiting** ends the local wait. Remote operations may continue. Refresh to check the resulting state.

## Moving an agent between projects

1. Save any instruction edits. In **Agent settings**, open the **⋯** menu at the top and choose **Export** to save a Kubernetes Agent manifest as `.agent.yaml`.
2. Select the destination project and choose **File → Import…**. Choose the file, review the configuration and change the name if needed.
3. Choose **Import**. Airo creates a new Agent through the Kubernetes API. An existing agent with the same name is never replaced.

The prototype accepts one `api.kagent.dev/v1alpha3` Agent in YAML (`.yaml` or `.yml`) or JSON. It keeps the name and full spec, including instructions, skills and tool references. It drops the source namespace, labels, annotations, ownership and status. Review the file for sensitive values before sharing it. Only import trusted files, since tools can access data in the destination project.

Referenced models, harnesses, external templates and MCP servers must be available in the destination. Edit the references in the manifest if their names differ. Triggers, credentials stored in separate resources and session history are not copied.

## Interface

Select an agent from the sidebar to open chat and settings. Press ⌘K on Mac or Ctrl+K elsewhere to search, then Enter to select the first match. Suggested questions fill the composer for editing before sending.

The avatars in `public/agents` and the app icon in `brand` were generated from the ADLC repository's `brand/agent/agent.js`. All artwork is bundled locally.

![Airo workspace with sample agents](docs/workspace.png)

[Account picker](docs/accounts.png) · [Agent selection](docs/select-agent.png) · [Compact dark mode preview](docs/compact-dark.png)

Click the welcome bot or the bot in Agent settings to cycle through Calm, Happy, Focused, Surprised, Sleepy, Worried and Wink. Both share a mood for the current app window. The mood is cosmetic and does not change agent configuration. Enable reduced motion in the operating system to disable gaze tracking, blinking and transitions while retaining manual mood selection.

## Desktop updates

Install a GitHub release once to enable updates. On macOS, move Airo to Applications before launching it. Local builds and pull request artifacts have no update feed. Airo CLI updates remain separate.

Choose **Check for Updates…** in the application menu or **Software updates** on the account picker to select Stable or Development. Manual macOS Dev builds default to Development. Other builds default to Stable. Development includes published stable releases and newer builds from main. Switching to Stable waits for a version newer than the installed build. Airo checks after ten seconds and every four hours unless automatic checks are disabled.

**Later** leaves a download icon beside your account at the bottom of the sidebar. Open the account menu and choose **Update Airo…** to return to the update dialog. Development prompts are limited to one per 24 hours. For automatic installers, **Update now** downloads the update and **Restart now** installs it. Finish ongoing work and save edits first.

### Testing Airo on a Mac

Download the universal DMG from [GitHub prereleases](https://github.com/airohq/airo-desktop/releases). Drag Airo into Applications. These development builds use an ad-hoc signature for Apple Silicon compatibility and have no Developer ID or notarization. If macOS cannot verify the developer, follow [Apple’s guidance](https://support.apple.com/en-us/102445) for a trusted app.

When a newer build is offered, **Update now** downloads its DMG into a new Airo folder under Downloads, verifies the GitHub asset checksum and opens the disk image. Save your work, quit Airo and drag the new app into Applications to replace the previous copy. Reopen Airo. This manual step also applies when moving to the first Developer ID signed build.

### Publishing from GitHub Actions

Use a public GitHub repository. The Desktop builds workflow embeds the repository name from GitHub Actions, and clients read public releases without a token. The publish job needs permission to write repository contents. Protect main and restrict who can change workflows and release tags.

Configure these Actions secrets before enabling releases.

| Platform | Secrets |
| --- | --- |
| macOS | `MAC_CSC_LINK` (base64 Developer ID Application certificate and private key in PKCS#12 format), `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Windows | `WIN_CSC_LINK` (base64 code-signing PFX with private key), `WIN_CSC_KEY_PASSWORD` |

- Pull requests build unsigned test artifacts retained for seven days. No release is published.
- Each push to main builds all platforms. After tests and packaging succeed, the current main commit publishes a prerelease. Superseded commits keep their Actions artifacts. The first Dev series uses the version in package.json. After a stable release, builds target the next minor version, e.g. `v0.2.0-dev.20261215123045` (UTC). Cleanup removes older matching prereleases and tags, keeping ten.
- For Stable, run **Actions → Desktop builds → Run workflow** on main with a higher version such as `0.2.0` or `0.2.1`. Review the draft, add highlights and any direct commits missing from GitHub's PR summaries, then publish. Notes start at the highest published stable tag. Labels `feature`, `enhancement`, `bug` and `fix` group merged PRs.
- Keep the universal macOS DMG and ZIP, x64 Windows NSIS installer, x64 Linux AppImage, block maps and all three latest YAML manifests attached to each release. The updater chooses the highest eligible version and reads its platform manifest from that specific tag.

Before announcing the first release, install a signed build on each platform, opt into Development, publish a newer build and verify download, restart and the installed version. Switch back to Stable and verify that the next stable release is offered.

Set the Actions repository variable `MANUAL_MAC_DEV=true` to publish ad-hoc signed universal DMGs with manual installation for Dev builds. Set `WINDOWS_TEST_ONLY_DEV=true` to keep Windows Dev builds as temporary test artifacts. Remove each variable when signing is configured for that platform. Stable releases always require all platforms.

With two Linux Dev releases published, run **Actions → Linux update smoke test** from main. A disposable Ubuntu 22.04 runner starts the previous build with a fixture credential plugin, selects Development, dismisses and reopens the offer, downloads the update and clicks Restart. It verifies the installed AppImage against the release checksum and checks that the new app requests credentials on startup.

### Tenant connections

Open **Account and tenant** → **Tenant settings…** → **Connections**. Choose **Add**, select a connector and give the connection a name. Select a row to view details. Use **Edit** to change the Slack workspace ID or CloudEvents token secret name. To use a different connector, create a new connection. Choose **⋯** for installation and deletion. When **Install** appears, complete installation in your browser. The account updates automatically. Deleting a connection affects every project that uses it.

### Project MCPs

Choose **MCP** above **Agents** in the sidebar. The project page lists MCPs with their connection, status and access. Search by name or connection. Select a row to inspect access and expand tool descriptions. Select the connection name in MCP details to open that connection in **Tenant settings**. The project stays on the MCP page. You can also open an attached MCP from agent details or the **Access** tab. Back returns to the agent. Choose **Edit** in the toolbar to change the MCP. To delete it, open the three-dot menu and choose **Delete**. Choose **MCP** in the breadcrumb to return to the list. Switch projects in the sidebar to manage a different project. Choose **Add** and select a tenant connection. **Allow all** includes future tools. **Allow selected** limits access to checked tools, even if you select every tool listed today. Search by name or description and expand a row for its exact ID and description. The checkbox at the bottom selects or deselects all matching tools. To add an unlisted tool, enter its exact name and choose **Add by name**. Enter comma-separated resource names or leave the field blank for all resources. Availability for agents and people updates automatically. Adding an MCP to an agent is a separate step in agent settings.
