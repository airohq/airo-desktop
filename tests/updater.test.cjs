const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createUpdater, newest } = require("../dist/updater");
const { plan, expired } = require("../scripts/release.cjs");

const build = "0.2.0-dev.20261215123045";
const releases = [
  { tag_name: "v0.1.0", draft: false, prerelease: false },
  { tag_name: "v0.2.0", draft: true, prerelease: false },
  { tag_name: "v" + build, draft: false, prerelease: true },
];

test("development version and stable notes use the previous published stable", () => {
  const history = releases.map((r) => ({
    tagName: r.tag_name,
    isDraft: r.draft,
    isPrerelease: r.prerelease,
  }));
  const date = new Date("2026-12-15T12:30:45Z");
  assert.deepEqual(plan(history.slice(0, 2), "", date), {
    version: build,
    previous: "v0.1.0",
  });
  assert.equal(plan(history, "0.1.1", date).previous, "v0.1.0");
  for (const bad of [
    "0.1.0",
    "0.2.0",
    "1.2.3-beta",
    "v1.0.0",
    "1.0.0\nother=bad",
  ])
    assert.throws(() => plan(history, bad, date));
  const versions = Array.from({ length: 11 }, (_, i) => ({
    tagName: "v0.2.0-dev." + (20261215120000 + i),
    isPrerelease: true,
  }));
  assert.deepEqual(
    expired([...versions, history[0], { ...versions[0], isDraft: true }]),
    [versions[0].tagName],
  );
});
test("stable excludes prereleases and drafts, dev graduates to stable", () => {
  assert.equal(newest(releases, "stable"), "0.1.0");
  assert.equal(newest(releases, "dev"), build);
  assert.equal(
    newest([...releases, { ...releases[1], draft: false }], "dev"),
    "0.2.0",
  );
});
function fixture(current = "0.1.0", list = async () => releases) {
  const events = [];
  const engine = Object.assign(new EventEmitter(), {
    setFeedURL(feed) {
      this.feed = feed;
    },
    async checkForUpdates() {
      return { updateInfo: { version: build }, isUpdateAvailable: true };
    },
    async downloadUpdate() {
      this.emit("download-progress", { percent: 55.3 });
    },
    quitAndInstall() {
      this.installed = true;
    },
  });
  const prefs = { channel: "stable", automatic: true };
  const updater = createUpdater(
    engine,
    "example/desktop",
    current,
    prefs,
    (p) => Object.assign(prefs, p),
    (s) => events.push(s),
    list,
  );
  return { ...updater, engine, events, prefs };
}
test("checks never download or restart until explicitly requested", async () => {
  const { engine, command, events, prefs } = fixture();
  assert.equal((await command("check")).status, "current");
  assert.equal((await command("dev")).status, "available");
  assert.equal(prefs.channel, "dev");
  assert.equal(
    engine.feed.url,
    "https://github.com/example/desktop/releases/download/v" + build + "/",
  );
  assert.equal(engine.autoDownload, false);
  assert.equal(engine.autoInstallOnAppQuit, false);
  await command("install");
  assert.equal(engine.installed, undefined);
  assert.equal((await command("download")).status, "ready");
  assert.equal(events.at(-2).percent, 55);
  assert.equal(engine.installed, undefined);
  await command("install");
  assert.equal(engine.installed, true);
});
test("switching to stable clears ready dev builds and never downgrades", async () => {
  const { engine, command } = fixture();
  await command("dev");
  await command("download");
  assert.equal((await command("stable")).status, "current");
  await command("install");
  assert.equal(engine.installed, undefined);
  assert.equal((await fixture(build).command("check")).status, "current");
});
test("disabled polling, failed checks and manual retry", async (t) => {
  t.mock.method(console, "error", () => {});
  let calls = 0;
  const { command, poll } = fixture("0.1.0", async () => {
    if (++calls === 1) throw Error("offline");
    return releases;
  });
  await command("disable");
  poll();
  assert.equal(calls, 0);
  assert.equal((await command("check")).status, "error");
  assert.equal((await command("check")).status, "current");
});

test("manual Mac updates pin the universal DMG, report progress and never restart", async (t) => {
  const name = `Airo-${build}-universal.dmg`;
  const digest = "sha256:" + "a".repeat(64);
  const asset = { name, digest };
  const download = t.mock.fn(async (url, checksum, progress) => {
    assert.equal(
      url,
      `https://github.com/example/desktop/releases/download/v${build}/${name}`,
    );
    assert.equal(checksum, digest);
    progress(42);
  });
  const events = [];
  const { command } = createUpdater(
    download,
    "example/desktop",
    "0.1.0",
    { channel: "dev", automatic: true },
    () => {},
    (s) => events.push(s),
    async () => [{ ...releases[2], assets: [asset] }],
  );
  const offer = await command("check");
  assert.equal(offer.manualMac, true);
  assert.equal(offer.status, "available");
  assert.equal(download.mock.callCount(), 0);
  assert.equal((await command("download")).status, "opened");
  assert.equal(events.at(-2).percent, 42);
  assert.equal((await command("install")).status, "opened");
  assert.equal(download.mock.callCount(), 1);
  assert.equal((await command("stable")).status, "current");
  await command("download");
  assert.equal(download.mock.callCount(), 1);
});

test("Mac rejects a missing or invalid release digest before downloading", async (t) => {
  t.mock.method(console, "error", () => {});
  const download = t.mock.fn();
  const { command } = createUpdater(
    download,
    "example/desktop",
    "0.1.0",
    { channel: "dev", automatic: true },
    () => {},
    () => {},
    async () => [
      {
        ...releases[2],
        assets: [{ name: `Airo-${build}-universal.dmg`, digest: "invalid" }],
      },
    ],
  );
  assert.equal((await command("check")).status, "error");
  await command("download");
  assert.equal(download.mock.callCount(), 0);
});
