const { test } = require("node:test");
const assert = require("node:assert/strict");
const { agentManifest } = require("../dist/manifest");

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
