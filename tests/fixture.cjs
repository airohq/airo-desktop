#!/usr/bin/env node
const fs = require("node:fs");
const file = process.env.AIRO_FIXTURE;
const state = JSON.parse(fs.readFileSync(file, "utf8"));
const args = process.argv.slice(2);
const flag = (k) => args[args.indexOf(k) + 1];
const print = (v) => console.log(JSON.stringify(v));
const check = require("node:assert/strict");
if (args[0] === "--account") {
  check.equal(flag("--account"), state.account);
  check.equal(flag("--tenant"), state.tenant);
  args.splice(0, 4);
  if (args[0] === "--project") {
    check.equal(flag("--project"), state.project);
    args.splice(0, 2);
  }
}
const [kind, verb, value] = args;
if (kind === "agent" && ["skill", "mcp", "update"].includes(verb)) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  if (verb === "skill" && flag("--") === "org/repo@missing") {
    console.error("Skill not found");
    process.exit(1);
  }
}
const agent = state.agents[flag("-a")];
if (verb === "list" && state.options[kind]) {
  console.log("CURRENT NAME");
  for (const n of state.options[kind])
    console.log(n === state[kind] ? "*" : " ", n);
} else if (verb === "--") {
  if (kind === "tenant") {
    state.projects ??= {};
    state.projects[state.tenant] = state.project;
    state.project = state.projects[value] ?? state.project;
  }
  state[kind] = value;
} else if (kind === "project" && verb === "create") {
  state.options.project.push(value);
} else if (kind === "mcp") console.log("NAME READY\ngithub True");
else if (kind === "connection" && verb === "list") {
  print({
    items: ["slack", "ci"].map((name) => ({
      metadata: { name: "acme-" + name },
      spec: { connectorRef: { name } },
      status:
        name === "slack"
          ? { reply: { modes: ["channel", "thread"], default: "thread" } }
          : {},
    })),
  });
} else if (kind === "connector" && verb === "list") {
  print({
    items: [
      {
        metadata: { name: "slack" },
        status: { presets: [{ name: "dm", description: "Direct messages" }] },
      },
    ],
  });
} else if (kind === "trigger" && verb === "get") {
  print(state.triggers.find((t) => t.metadata.name === value));
} else if (kind === "trigger" && verb === "delete") {
  state.triggers = state.triggers.filter((t) => t.metadata.name !== value);
} else if (kind === "trigger" && verb === "create") {
  if (state.triggers.some((t) => t.metadata.name === value)) {
    console.error("Trigger already exists");
    process.exit(1);
  }
  check.equal(flag("--agent"), "assistant");
  check.ok(args.includes("--wait=false"));
  const slack = flag("--connection") === "acme-slack";
  if (slack) {
    check.equal(flag("--on"), "dm");
    check.equal(flag("--reply"), "channel");
  } else {
    check.equal(flag("--connection"), "acme-ci");
    check.ok(!args.includes("--on") && !args.includes("--reply"));
    check.ok(args.includes('--filter=event.type == "build.failed"'));
  }
  state.triggers.push({
    metadata: { name: value },
    spec: {
      target: { agentRef: { name: flag("--agent") } },
      connectionRef: { name: flag("--connection") },
      filter: slack ? 'event.type == "dm"' : 'event.type == "build.failed"',
    },
  });
} else if (kind === "trigger" && verb === "list") {
  check.equal(flag("-o"), "json");
  if (!state.triggers) process.exit(1);
  print({ items: state.triggers });
} else if (kind === "modelconfig" && verb === "list") {
  check.equal(flag("-o"), "json");
  print({
    items: [
      {
        metadata: { name: "fast" },
        spec: { provider: "Anthropic", model: "haiku" },
      },
      {
        metadata: { name: "mini" },
        spec: { provider: "OpenAI", model: "gpt-mini" },
      },
      {
        metadata: { name: "large" },
        spec: { provider: "OpenAI", model: "gpt-large" },
      },
    ],
  });
} else if (kind === "agent") {
  if (verb === "list")
    print({
      items: Object.entries(state.agents).map(([name, inline]) => ({
        metadata: { name },
        status: {
          conditions: [
            { type: "Ready", status: name === "developer" ? "False" : "True" },
          ],
        },
        spec: { template: { inline } },
      })),
    });
  else if (verb === "update" || verb === "create") {
    const target = (state.agents[value] ??= {});
    if (args.includes("--prompt-file")) {
      check.equal(flag("--prompt-file"), "-");
      target.systemPrompt = fs.readFileSync(0, "utf8");
    }
    if (args.includes("--model")) {
      if (verb === "update") check.ok(!args.includes("--prompt-file"));
      target.modelConfig = { name: flag("--model") };
    }
  } else {
    const add = value === "add",
      name = flag("--");
    if (verb === "skill")
      agent.skills = add ? [{ name: name.split("@").pop() }] : [];
    else if (verb === "mcp")
      agent.tools = add ? [{ mcp: { server: { name } } }] : [];
    else throw Error(args);
  }
} else if (kind === "chat") {
  if (flag("--") === "fail") {
    console.error("airo chat -a demo -r failed-session");
    console.error("Provider quota reached");
    process.exit(1);
  }
  if (state.chat.length) check.equal(flag("--resume"), "test-session");
  state.chat.push(
    { from: "you", text: flag("--") },
    { from: "agent", text: "**Answer** " + flag("--") },
  );
  console.error("airo chat -a demo -r test-session");
  if (flag("--") === "first") {
    const pause = () =>
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    pause();
    console.error("Used search private query");
    pause();
    process.stdout.write("**Answer** ");
    pause();
    console.log("first");
  } else console.log(state.chat.at(-1).text);
} else if (kind === "session" && verb === "list")
  print(
    state.chat.length
      ? [
          {
            id: "test-session",
            firstPrompt: state.chat[0].text,
            lastActive: new Date().toISOString(),
          },
          {
            id: "earlier",
            firstPrompt: "Review open pull requests and identify blockers",
            lastActive: "2026-03-08T11:00:00Z",
          },
          {
            id: "older",
            firstPrompt: "Plan the next release",
            lastActive: "2026-02-20T11:00:00Z",
          },
        ]
      : [],
  );
else if (kind === "session" && verb === "view")
  print({
    turns: [
      {
        messages:
          value === "failed-session"
            ? [{ from: "agent", text: "Saved failed turn" }]
            : state.chat,
      },
    ],
  });
else throw Error(args);
if (verb !== "list" && verb !== "view" && verb !== "get")
  fs.writeFileSync(file, JSON.stringify(state));
