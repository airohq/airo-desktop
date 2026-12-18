const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const yaml = require("yaml");
const { StreamResponse, Task } = require("@a2a-js/sdk");
const { configuration, name } = require("../dist/kube");
const { history, turn, connectChat } = require("../dist/chat");
const { resolveSkill } = require("../dist/skill");

test("switches only the requested kubeconfig fields, detects concurrent edits and rejects stale scopes", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "airo-kube-"));
  const previous = process.env.KUBECONFIG;
  t.after(() => {
    if (previous === undefined) delete process.env.KUBECONFIG;
    else process.env.KUBECONFIG = previous;
    fs.rmSync(dir, { recursive: true });
  });
  const file = path.join(dir, "config");
  process.env.KUBECONFIG = file;
  const raw = {
    apiVersion: "v1",
    kind: "Config",
    "current-context": "one",
    contexts: ["one", "two"].map((n) => ({
      name: n,
      context: {
        user: "user",
        cluster: "test",
        namespace: n + "-project",
        extensions: [{ name: "airohq.dev/tenant", extension: n }],
      },
    })),
    users: [
      {
        name: "user",
        user: {
          token: "fixture",
          extensions: [{ name: "other", extension: { a: true } }],
        },
      },
    ],
    clusters: [
      { name: "test", cluster: { server: "https://example.invalid" } },
    ],
  };
  fs.writeFileSync(file, "# Preserve this comment\n" + yaml.stringify(raw));
  const first = configuration();
  first.select("tenant", "two");
  const next = configuration();
  assert.equal(next.tenants.current, "two");
  assert.throws(
    () =>
      next.connect(
        { account: "user", tenant: "one", project: "one-project" },
        new AbortController().signal,
      ),
    /Workspace changed/,
  );
  assert.throws(() => first.select("project", "other"), /Kubeconfig changed/);
  next.select("project", "another");
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /Preserve this comment/);
  const saved = yaml.parse(source);
  assert.deepEqual(saved.contexts[0], raw.contexts[0]);
  assert.deepEqual(
    saved.users[0].user.extensions[0],
    raw.users[0].user.extensions[0],
  );
  assert.equal(saved.contexts[1].context.namespace, "another");
  assert.equal(saved.users[0].user.extensions[1].extension, "two");
  assert.equal(fs.existsSync(file + ".lock"), false);
});

test("rejects invalid names and non-TLS remote gateways before authenticating", async () => {
  for (const bad of ["../secrets", "x?watch=true", "a/b", "x#", ""])
    assert.throws(() => name(bad));
  await assert.rejects(
    connectChat(
      { json: async () => ({ data: { url: "http://example.org" } }) },
      "team",
      "agent",
      false,
    ),
    /HTTPS/,
  );
});

test("A2A history orders timeline entries and separates provider summaries", () => {
  const task = Task.fromJSON({
    history: [{ role: "ROLE_USER", parts: [{ text: "question" }] }],
    artifacts: [
      {
        metadata: {
          "kagent.dev/a2a/timeline-position": "2026-03-10T12:00:02Z",
        },
        parts: [{ text: "answer" }],
      },
      {
        metadata: {
          "kagent.dev/a2a/timeline-position": "2026-03-10T12:00:01Z",
        },
        parts: [
          { text: "summary", metadata: { "kagent.dev/a2a/thought": true } },
        ],
      },
    ],
  });
  assert.deepEqual(history([task]), [
    { from: "you", text: "question" },
    { from: "agent", text: "answer", thought: "summary" },
  ]);
});

test("a dropped A2A stream retains the context and cannot signal success", async () => {
  const client = {
    async *sendMessageStream() {
      yield StreamResponse.fromJSON({
        task: {
          id: "t",
          contextId: "ctx",
          status: { state: "TASK_STATE_WORKING" },
        },
      });
    },
  };
  const result = await turn(
    client,
    { text: "test" },
    new AbortController().signal,
    () => {},
  );
  assert.equal(result.id, "ctx");
  assert.match(result.error, /before completion/);
});

test("resolves GitHub skill names to a commit and preserves a pinned OCI digest", async (t) => {
  const sha = "a".repeat(40);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return Response.json(
      url.endsWith("/commits/HEAD")
        ? { sha }
        : {
            tree: [
              { path: "skills/pdf/SKILL.md" },
              { path: "skills/doc/SKILL.md" },
            ],
          },
    );
  });
  const signal = new AbortController().signal;
  const { entry } = await resolveSkill("org/repo@pdf", signal);
  assert.deepEqual(entry, {
    name: "pdf",
    source: {
      git: { url: "https://github.com/org/repo", commit: sha },
      path: "skills/pdf",
    },
  });
  assert.equal(
    calls.at(-1),
    "https://api.github.com/repos/org/repo/git/trees/" + sha + "?recursive=1",
  );
  const image = "ghcr.io/org/skill@sha256:" + "d".repeat(64);
  assert.equal(
    (await resolveSkill("oci://" + image, signal)).entry.source.oci,
    image,
  );
  assert.equal(calls.length, 2);
});
