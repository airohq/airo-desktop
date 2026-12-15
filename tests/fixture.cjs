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
else if (kind === "agent") {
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
    check.equal(flag("--prompt-file"), "-");
    state.agents[value] = {
      ...state.agents[value],
      systemPrompt: fs.readFileSync(0, "utf8"),
    };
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
    { from: "agent", text: "Answer " + flag("--") },
  );
  console.error("airo chat -a demo -r test-session");
  console.log(state.chat.at(-1).text);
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
if (verb !== "list" && verb !== "view")
  fs.writeFileSync(file, JSON.stringify(state));
