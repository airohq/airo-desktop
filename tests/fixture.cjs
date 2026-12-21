const fs = require("node:fs");
const http = require("node:http");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const yaml = require("yaml");
const models = [
  ["fast", "Anthropic", "haiku"],
  ["mini", "OpenAI", "gpt-mini"],
  ["large", "OpenAI", "gpt-large"],
].map(([name, provider, model]) => ({
  metadata: {
    name,
    annotations: {
      "models.airohq.dev/api-format":
        provider === "Anthropic" ? "messages" : "responses",
    },
  },
  spec: { provider, model },
}));
const metadata = (name) => ({ name, resourceVersion: "1", uid: name });
const msg = (text, role = "ROLE_AGENT") => ({ role, parts: [{ text }] });

async function rpc(state, { id, params, method }, res, save) {
  const result = (value) =>
    JSON.stringify({ jsonrpc: "2.0", id, result: value });
  const status = {
    state: "TASK_STATE_COMPLETED",
    timestamp: "2026-03-08T11:00:00Z",
  };
  if (method === "ListTasks") {
    const tasks = state.chat.map((prompt, i) => ({
      id: "turn-" + i,
      contextId: "test-session",
      status,
      history: [msg(prompt, "ROLE_USER")],
      artifacts: [
        {
          artifactId: "reply",
          parts: [
            {
              text: "private summary",
              metadata: { "kagent.dev/a2a/thought": true },
            },
            { text: "**Answer** " + prompt },
          ],
        },
      ],
    }));
    if (tasks.length && !params.contextId)
      tasks.push({
        id: "earlier-task",
        contextId: "earlier",
        status: {
          state: state.earlierStopped
            ? "TASK_STATE_CANCELED"
            : "TASK_STATE_WORKING",
          timestamp: "2026-02-20T11:00:00Z",
        },
        history: [msg("Review pull requests", "ROLE_USER")],
      });
    if (params.contextId === "failed-session")
      return res.end(
        result({
          tasks: [
            {
              id: "bad",
              contextId: params.contextId,
              status,
              history: [msg("Saved failed turn")],
            },
          ],
        }),
      );
    return res.end(result({ tasks }));
  }
  if (method === "CancelTask") {
    if (params.id === "earlier-task") {
      state.earlierStopped = true;
      save();
      return res.end(
        result({
          id: params.id,
          contextId: "earlier",
          status: { state: "TASK_STATE_CANCELED" },
        }),
      );
    }
    assert.equal(params.id, "long-task");
    state.canceled = true;
    save();
    return res.end(
      result({
        id: params.id,
        contextId: "long-session",
        status: { state: "TASK_STATE_CANCELED" },
      }),
    );
  }
  assert.equal(method, "SendStreamingMessage");
  const prompt = params.message.parts[0].text;
  const contextId =
    prompt === "fail"
      ? "failed-session"
      : prompt === "stop"
        ? "long-session"
        : "test-session";
  const taskId = prompt === "stop" ? "long-task" : "turn";
  res.setHeader("Content-Type", "text/event-stream");
  const send = (value) => res.write("data: " + result(value) + "\n\n");
  const artifact = (artifactId, parts, append = false) =>
    send({
      artifactUpdate: {
        taskId,
        contextId,
        artifact: { artifactId, parts },
        append,
      },
    });
  send({
    task: { id: taskId, contextId, status: { state: "TASK_STATE_WORKING" } },
  });
  if (prompt === "stop") {
    artifact("wait", [
      {
        data: { name: "waiting" },
        metadata: { "kagent.dev/a2a/part-type": "function_call" },
      },
    ]);
    return;
  }
  if (prompt === "fail") {
    send({
      statusUpdate: {
        taskId,
        contextId,
        status: {
          state: "TASK_STATE_FAILED",
          message: msg("Provider quota reached"),
        },
      },
    });
    return res.end();
  }
  if (state.chat.length) assert.equal(params.message.contextId, "test-session");
  state.chat.push(prompt);
  save();
  if (prompt === "first") {
    artifact("thought", [
      {
        text: "Checking sources",
        metadata: { "kagent.dev/a2a/thought": true },
      },
    ]);
    await delay(600);
    artifact("tool", [
      {
        data: { name: "search", args: { query: "private query" } },
        metadata: { "kagent.dev/a2a/part-type": "function_call" },
      },
    ]);
    await delay(600);
    artifact("reply", [{ text: "**Answer** " }]);
    await delay(600);
    artifact("reply", [{ text: "first" }], true);
  }
  artifact("reply", [{ text: "**Answer** " + prompt }]);
  send({ statusUpdate: { taskId, contextId, status } });
  res.end();
}

exports.start = async function (file, kubeconfig, t) {
  const load = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const watches = new Map();
  const revisions = new Map();
  const revision = (path) => String(revisions.get(path) ?? 1);
  const event = '{"type":"MODIFIED","object":{}}\n';
  function changed(path) {
    revisions.set(path, Number(revision(path)) + 1);
    for (const [w, resource] of watches) if (resource === path) w.end(event);
  }
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.headers.authorization, "Bearer fixture");
      const url = new URL(req.url, origin);
      const providerPath = "/apis/models.airohq.dev/v1alpha1/providers";
      const state = load(),
        save = () => {
          fs.writeFileSync(file, JSON.stringify(state));
          const collection = url.pathname.match(
            /^(.+\/(providers|connections|mcps))(?:\/[^/]+)?$/,
          );
          if (collection) changed(collection[1]);
          if (url.pathname.endsWith("/credentialsubmissions"))
            changed(providerPath);
        };
      function patch(item) {
        assert.equal(
          req.headers["content-type"],
          "application/merge-patch+json",
        );
        assert.deepEqual(body.metadata, {
          resourceVersion: item.metadata.resourceVersion,
        });
        assert.ok(!body.spec.connectorRef);
        item.spec = { ...item.spec, ...body.spec };
        item.metadata.generation++;
        item.metadata.resourceVersion = String(
          Number(item.metadata.resourceVersion) + 1,
        );
        save();
        res.end(JSON.stringify(item));
      }
      const send = (value) => res.end(JSON.stringify(value));
      const list = (items) =>
        send({ metadata: { resourceVersion: revision(url.pathname) }, items });
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = raw && JSON.parse(raw);
      res.setHeader("Content-Type", "application/json");
      if (url.pathname.startsWith("/agents/")) {
        assert.equal(req.headers["a2a-version"], "1.0");
        return await rpc(state, body, res, save);
      }
      const currentTenant = () =>
        yaml
          .parse(fs.readFileSync(kubeconfig, "utf8"))
          ["current-context"].split("/")
          .at(-1);
      if (url.searchParams.has("watch")) {
        if (/\/(providers|connections)$/.test(url.pathname))
          assert.equal(
            url.searchParams.get("labelSelector"),
            "airohq.dev/tenant=" + currentTenant(),
          );
        const from = url.searchParams.get("resourceVersion");
        assert.ok(from && Number(from) <= Number(revision(url.pathname)));
        if (from !== revision(url.pathname)) return res.end(event);
        watches.set(res, url.pathname);
        res.on("close", () => watches.delete(res));
        res.flushHeaders();
        return;
      }
      const labels = { "airohq.dev/tenant": "acme" };
      const conditions = [
        {
          type: "Ready",
          status: "False",
          reason: "CredentialsRequired",
          observedGeneration: 1,
        },
      ];
      if (url.pathname === providerPath) {
        if (req.method === "POST") {
          assert.deepEqual(body.metadata, { name: "acme-demo", labels });
          assert.deepEqual(body.spec, {
            type: "OpenAICompatible",
            baseURL: "https://example.com/v1",
          });
          state.provider = {
            ...body,
            metadata: { ...metadata("acme-demo"), labels, generation: 1 },
            status: { conditions, request: "demo-key", audience: "fixture" },
          };
          save();
          return send(state.provider);
        }
        assert.equal(
          url.searchParams.get("labelSelector"),
          "airohq.dev/tenant=acme",
        );
        return list(
          [
            state.provider,
            {
              metadata: {
                name: "beta-other",
                labels: { "airohq.dev/tenant": "beta" },
              },
            },
          ].filter(Boolean),
        );
      }
      if (url.pathname === providerPath + "/acme-demo") {
        if (req.method === "PATCH") return patch(state.provider);
        if (req.method === "DELETE") {
          assert.deepEqual(body.preconditions, {
            uid: "acme-demo",
            resourceVersion: state.provider.metadata.resourceVersion,
          });
          delete state.provider;
          save();
          return send({});
        }
        return send(state.provider);
      }
      if (
        url.pathname ===
        "/apis/credentials.airohq.dev/v1alpha1/credentialrequests/demo-key"
      )
        return send({
          metadata: {
            ...metadata("demo-key"),
            generation: 1,
            labels,
            ownerReferences: [{ controller: true, uid: "acme-demo" }],
          },
          spec: { audience: "fixture", fields: [{ name: "apiKey" }] },
          status: { conditions },
        });
      if (
        url.pathname ===
        "/apis/submissions.airohq.dev/v1alpha1/credentialsubmissions"
      ) {
        assert.equal(req.method, "POST");
        assert.deepEqual(body.spec, {
          requestRef: metadata("demo-key"),
          values: { apiKey: "fixture-key" },
        });
        state.provider.status.conditions = [{ type: "Ready", status: "True" }];
        state.provider.status.modelCount = 2;
        save();
        return send({});
      }
      const [, resource, key] =
        url.pathname.match(
          /\/(namespaces|configmaps|agents|harnesses|mcps|modelconfigs|connections|connectors|triggers)(?:\/([^/]+))?$/,
        ) || [];
      if (resource === "namespaces") {
        if (req.method === "POST") {
          state.options.project.push(body.metadata.name);
          save();
          return send(body);
        }
        await delay(150);
        return list(
          state.options.project.map((name) => ({ metadata: metadata(name) })),
        );
      }
      if (resource === "configmaps" && key === "kagent")
        return send({ data: { url: origin } });
      if (resource === "mcps") {
        const base =
          "/apis/mcp.airohq.dev/v1alpha1/namespaces/acme-development/mcps";
        if (req.method === "POST") {
          assert.equal(url.pathname, base);
          assert.equal(body.kind, "MCP");
          assert.deepEqual(body.metadata, {
            name: "issues",
            namespace: "acme-development",
          });
          assert.deepEqual(body.spec, {
            connection: "acme-ci",
            tools: ["list", "read"],
            resources: ["team/repo"],
          });
          state.mcp = {
            ...body,
            metadata: { ...metadata("issues"), generation: 1 },
          };
          save();
          return send(state.mcp);
        }
        if (key) {
          assert.equal(url.pathname, base + "/issues");
          if (req.method === "PATCH") {
            assert.equal(body.metadata.resourceVersion, "1");
            assert.deepEqual(body.spec, {
              connection: "acme-ci",
              tools: ["read"],
              resources: ["team/repo"],
            });
            state.mcp.spec = body.spec;
            state.mcp.metadata.generation++;
            save();
          }
          if (req.method === "DELETE") {
            assert.deepEqual(body.preconditions, {
              uid: key,
              resourceVersion: "1",
            });
            delete state.mcp;
            save();
            return send({});
          }
          return send(state.mcp);
        }
        return list([
          ...(state.mcp ? [state.mcp] : []),
          {
            metadata: { ...metadata("github"), generation: 1 },
            spec: {
              connection: url.pathname === base ? "acme-ci" : "beta-ci",
              tools: state.githubTools,
            },
          },
        ]);
      }
      if (resource === "modelconfigs")
        return key
          ? send(models.find((m) => m.metadata.name === key))
          : list(models);
      if (resource === "harnesses") {
        const harnesses = ["claude", "codex"].map((name) => ({
          metadata: {
            ...metadata(name),
            annotations: {
              "airohq.dev/default-harness": String(name === "codex"),
              "models.airohq.dev/api-formats":
                name === "claude" ? "messages" : "responses",
            },
          },
          spec: { [name]: {} },
        }));
        return key
          ? send(harnesses.find((h) => h.metadata.name === key))
          : list(harnesses);
      }
      if (resource === "connections") {
        if (
          url.searchParams.get("labelSelector") === "airohq.dev/tenant=beta"
        ) {
          return list([
            {
              metadata: {
                ...metadata("beta-ci"),
                labels: { "airohq.dev/tenant": "beta" },
              },
              spec: { connectorRef: { name: "ci" } },
              status: {
                mcp: { tools: state.betaTools ?? [{ name: "build" }] },
              },
            },
          ]);
        }
        if (req.method === "POST" && state.samples) {
          if (
            state.samples.some((c) => c.metadata.name === body.metadata.name)
          ) {
            res.statusCode = 409;
            return send({ message: "Connection already exists." });
          }
          const created = {
            ...body,
            metadata: {
              ...metadata(body.metadata.name),
              generation: 1,
              labels,
            },
          };
          state.samples.push(created);
          save();
          return send(created);
        }
        if (req.method === "POST") {
          assert.deepEqual(body.metadata, { name: "acme-support", labels });
          assert.deepEqual(body.spec, {
            connectorRef: { name: "slack" },
            slack: { teamID: "T123" },
          });
          state.connection = {
            ...body,
            metadata: {
              ...metadata(body.metadata.name),
              generation: 1,
              labels,
            },
            status: { install: { url: "https://install.example.org/start" } },
          };
          save();
          return send(state.connection);
        }
        if (key) {
          if (state.samples) {
            const sample = state.samples.find((c) => c.metadata.name === key);
            if (sample) {
              if (req.method === "PATCH") return patch(sample);
              if (req.method === "DELETE") {
                state.samples = state.samples.filter((c) => c !== sample);
                save();
                return send({});
              }
              return send(sample);
            }
          }
          assert.equal(key, state.connection.metadata.name);
          if (req.method === "PATCH") return patch(state.connection);
          if (req.method === "DELETE") {
            assert.deepEqual(body.preconditions, {
              uid: key,
              resourceVersion: state.connection.metadata.resourceVersion,
            });
            delete state.connection;
            save();
            return send({});
          }
          return send(state.connection);
        }
        return list([
          ...(state.connection ? [state.connection] : []),
          ...(state.samples ??
            ["slack", "ci"].map((name) => ({
              metadata: { ...metadata("acme-" + name), labels, generation: 1 },
              spec: { connectorRef: { name } },
              status:
                name === "slack"
                  ? {
                      reply: {
                        modes: ["channel", "thread"],
                        default: "thread",
                      },
                    }
                  : {
                      mcp: {
                        tools: [
                          {
                            name: "add_comment_to_pending_review",
                            description:
                              "Add a review comment to the latest pending pull request review. A pending review must already exist for this request.",
                          },
                          {
                            name: "add_issue_comment",
                            description:
                              "Add a comment to an issue or pull request in a repository.",
                          },
                          ...[
                            "create_branch",
                            "create_issue",
                            "create_pull_request",
                            "delete_file",
                            "fork_repository",
                            "get_commit",
                            "get_file_contents",
                            "get_label",
                            "get_latest_release",
                            "get_me",
                            "get_release_by_tag",
                            "get_tag",
                            "get_team_members",
                            "get_teams",
                            "issue_read",
                            "issue_write",
                            "list_branches",
                            "list_commits",
                            "list_issue_types",
                            "list_issues",
                            "list_pull_requests",
                            "list_releases",
                            "list_tags",
                            "merge_pull_request",
                            "pull_request_read",
                            "pull_request_review_write",
                            "push_files",
                            "request_copilot_review",
                            "search_code",
                            "search_issues",
                            "search_pull_requests",
                            "search_repositories",
                            "search_users",
                            "sub_issue_write",
                            "update_pull_request",
                            "update_pull_request_branch",
                            "update_repository",
                            "upload_release_asset",
                            "list_workflows",
                          ].map((name) => ({ name })),
                          { name: "list", description: "List issues" },
                          { name: "read", description: "Read an issue" },
                          { name: "write", description: "Update an issue" },
                        ],
                      },
                    },
            }))),
        ]);
      }
      if (resource === "connectors")
        return list([
          {
            metadata: metadata("slack"),
            spec: { type: "slack" },
            status: {
              presets: [
                {
                  name: "dm",
                  description: "Direct messages",
                  trigger: { filter: 'event.type == "dm"' },
                },
              ],
            },
          },
          { metadata: metadata("ci"), spec: { type: "cloudevents" } },
        ]);
      if (resource === "triggers") {
        if (!state.triggers) {
          res.statusCode = 403;
          return send({ message: "Forbidden" });
        }
        if (req.method === "POST") {
          if (
            state.triggers.some((x) => x.metadata.name === body.metadata.name)
          ) {
            res.statusCode = 409;
            return send({ message: "Trigger already exists" });
          }
          assert.equal(body.spec.target.agentRef.name, "assistant");
          if (body.spec.connectionRef.name === "acme-slack") {
            assert.equal(body.spec.filter, 'event.type == "dm"');
            assert.equal(body.spec.reply.mode, "channel");
          } else assert.equal(body.spec.filter, 'event.type == "build.failed"');
          body.metadata = metadata(body.metadata.name);
          state.triggers.push(body);
          save();
          return send(body);
        }
        if (req.method === "DELETE") {
          assert.equal(body.preconditions.uid, key);
          state.triggers = state.triggers.filter(
            (x) => x.metadata.name !== key,
          );
          save();
          return send({});
        }
        return key
          ? send(state.triggers.find((x) => x.metadata.name === key))
          : list(state.triggers);
      }
      if (resource === "agents") {
        if (req.method === "POST") {
          (state.harnesses ??= {})[body.metadata.name] =
            body.spec.harnessRef.name;
          assert.ok(!Object.hasOwn(state.agents, body.metadata.name));
          state.createdAgent = body;
          state.agents[body.metadata.name] = body.spec.template.inline;
          save();
          return send(body);
        }
        if (req.method === "PATCH") {
          assert.equal(body.metadata.resourceVersion, "1");
          await delay(500);
          if (body.spec.harnessRef)
            (state.harnesses ??= {})[key] = body.spec.harnessRef.name;
          Object.assign(state.agents[key], body.spec.template.inline);
          save();
          return send(body);
        }
        const agents = Object.entries(state.agents).map(([name, inline]) => ({
          apiVersion: "api.kagent.dev/v1alpha3",
          kind: "Agent",
          metadata: metadata(name),
          spec: {
            template: { inline },
            harnessRef: { name: state.harnesses?.[name] ?? "claude" },
          },
          status: {
            conditions: [
              {
                type: "Ready",
                status: name === "developer" ? "False" : "True",
              },
            ],
          },
        }));
        return key
          ? send(agents.find((x) => x.metadata.name === key))
          : list(agents);
      }
      throw Error(req.url);
    } catch (e) {
      console.error(e);
      res.statusCode = 500;
      res.end(JSON.stringify({ message: e.message }));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const state = load();
  const config = {
    apiVersion: "v1",
    kind: "Config",
    clusters: [
      {
        name: "test",
        cluster: { server: origin, "insecure-skip-tls-verify": true },
      },
    ],
    users: state.options.account.map((name) => ({
      name,
      user: { token: "fixture" },
    })),
    contexts: state.options.account.flatMap((user) =>
      state.options.tenant.map((tenant) => ({
        name: user + "/" + tenant,
        context: {
          user,
          namespace: state.project,
          cluster: "test",
          extensions: [{ name: "airohq.dev/tenant", extension: tenant }],
        },
      })),
    ),
    "current-context": state.account + "/" + state.tenant,
  };
  function write() {
    fs.writeFileSync(kubeconfig, yaml.stringify(config));
  }
  write();
  return {
    unselect() {
      config["current-context"] = "";
      write();
    },
    change() {
      for (const w of watches.keys()) w.end(event);
    },
    update(path, mutate) {
      const state = load();
      mutate(state);
      fs.writeFileSync(file, JSON.stringify(state));
      changed(path);
    },
    watching(path) {
      return [...watches.values()].includes(path);
    },
  };
};
