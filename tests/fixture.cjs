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
  const watches = new Set();
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.headers.authorization, "Bearer fixture");
      const state = load(),
        save = () => fs.writeFileSync(file, JSON.stringify(state));
      const url = new URL(req.url, origin);
      const send = (value) => res.end(JSON.stringify(value));
      const list = (items) =>
        send({ metadata: { resourceVersion: "1" }, items });
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = raw && JSON.parse(raw);
      res.setHeader("Content-Type", "application/json");
      if (url.pathname.startsWith("/agents/")) {
        assert.equal(req.headers["a2a-version"], "1.0");
        return await rpc(state, body, res, save);
      }
      if (url.searchParams.has("watch")) {
        assert.equal(url.searchParams.get("resourceVersion"), "1");
        watches.add(res);
        res.on("close", () => watches.delete(res));
        res.flushHeaders();
        return;
      }
      const providerPath = "/apis/models.airohq.dev/v1alpha1/providers";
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
        if (req.method === "DELETE") {
          assert.deepEqual(body.preconditions, {
            uid: "acme-demo",
            resourceVersion: "1",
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
      if (resource === "mcps") return list([{ metadata: metadata("github") }]);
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
      if (resource === "connections")
        return list(
          ["slack", "ci"].map((name) => ({
            metadata: metadata("acme-" + name),
            spec: { connectorRef: { name } },
            status:
              name === "slack"
                ? { reply: { modes: ["channel", "thread"], default: "thread" } }
                : {},
          })),
        );
      if (resource === "connectors")
        return list([
          {
            metadata: metadata("slack"),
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
      for (const w of watches) w.end('{"type":"MODIFIED","object":{}}\n');
    },
  };
};
