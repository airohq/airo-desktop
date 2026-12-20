const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  agentManifest,
  readManifest,
  manifestYaml,
} = require("../dist/manifest");

const agent = {
  apiVersion: "api.kagent.dev/v1alpha3",
  kind: "Agent",
  metadata: { name: "reviewer" },
  spec: {
    harnessRef: { name: "claude" },
    template: {
      inline: {
        systemPrompt: "Review changes.\n",
        skills: [{ name: "review", version: "pinned" }],
        tools: [{ mcp: { server: { name: "github" } } }],
      },
    },
  },
};

test("keeps the complete spec and drops source metadata and status", () => {
  assert.deepEqual(
    agentManifest({
      ...agent,
      metadata: {
        ...agent.metadata,
        namespace: "source",
        ownerReferences: [{}],
        annotations: { key: "private" },
      },
      status: { ready: true },
    }),
    agent,
  );
  const external = {
    ...agent,
    spec: { template: { ref: { name: "shared" } } },
  };
  assert.deepEqual(agentManifest(external), external);
});

test("rejects other resources, lists, invalid names and missing templates", () => {
  for (const value of [
    null,
    [agent],
    { ...agent, kind: "Secret" },
    { ...agent, apiVersion: "v1" },
    { ...agent, spec: {} },
    { ...agent, metadata: { name: "../agent" } },
  ])
    assert.throws(() => agentManifest(value));
});

test("YAML preserves multiline instructions and ambiguous strings", () => {
  const source = structuredClone(agent);
  source.metadata.name = "yes";
  source.spec.template.inline.systemPrompt =
    "## Role\nReview: changes\n---\n# Keep this line\n";
  const yaml = manifestYaml(source);
  assert.match(yaml, /systemPrompt: \|/);
  assert.match(yaml, /name: "yes"/);
  assert.deepEqual(readManifest(yaml, "agent.yml"), source);
  assert.deepEqual(readManifest(JSON.stringify(source), "agent.json"), source);
});

test("rejects malformed or multiple YAML documents and aliases", () => {
  const yaml = manifestYaml(agent);
  for (const input of [
    yaml + "---\n" + yaml,
    yaml + "bad: [",
    yaml + "extra: &a [*a]\n",
  ])
    assert.throws(() => readManifest(input, "agent.yaml"), /Invalid YAML/);
});
