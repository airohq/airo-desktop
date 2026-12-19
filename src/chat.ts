import {
  AgentCard,
  CancelTaskRequest,
  ListTasksRequest,
  Role,
  SendMessageRequest,
  TaskState as State,
  type Task,
  type Part,
} from "@a2a-js/sdk";
import { JsonRpcTransportFactory, type Transport } from "@a2a-js/sdk/client";
import type { Action, ChatEvent, Message, Session, Reply } from "./api";
import { Cluster, name } from "./kube";
import { setTimeout as delay } from "node:timers/promises";

type Chat = Extract<
  Action,
  { op: "chat" | "history" | "sessions" | "cancelTask" }
>;
const prefix = "kagent.dev/a2a/";
const text = (parts: Part[], thought = false) =>
  parts
    .filter((p) => (p.metadata?.[prefix + "thought"] === true) === thought)
    .map((p) => (p.content?.$case === "text" ? p.content.value : ""))
    .join("");
const created = (task: Task) =>
  String(
    task.metadata?.[prefix + "task-created-at"] || task.status?.timestamp || "",
  );
const time = (s: string) => Date.parse(s) || 0;

export async function connectChat(
  k: Cluster,
  project: string,
  agent: string,
  wait: boolean,
) {
  const base = "/api/v1/namespaces/" + name(project) + "/configmaps";
  const cm = await k.json(base + "/kagent");
  const endpoint = new URL(cm.data.url);
  if (
    endpoint.protocol !== "https:" &&
    !(endpoint.hostname === "127.0.0.1" && endpoint.origin === k.server)
  )
    throw Error("Agent endpoint must use HTTPS");
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error("Invalid agent endpoint");
  if (wait && cm.data.readinessConfigMap) {
    const marker = name(cm.data.readinessConfigMap);
    const deadline = Date.now() + 120000;
    while (
      !(await k.json(base + "?fieldSelector=metadata.name%3D" + marker)).items
        .length
    ) {
      if (Date.now() > deadline)
        throw Error("Still waiting for project credentials");
      await delay(1500, undefined, { signal: k.signal });
    }
  }
  const url =
    endpoint.href.replace(/\/$/, "") + "/agents/" + project + "/" + name(agent);
  const factory = new JsonRpcTransportFactory({
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers);
      const context = await k.auth();
      void context.getDispatcher()?.close();
      const auth = new Headers(context.getHeaders()).get("authorization");
      if (!auth?.startsWith("Bearer "))
        throw Error("Chat requires a Kubernetes bearer token. Run airo login.");
      headers.set("Authorization", auth);
      headers.set("A2A-Version", "1.0");
      return fetch(input, { ...init, headers, redirect: "error" });
    },
  });
  return factory.create(
    url,
    AgentCard.fromJSON({
      supportedInterfaces: [
        { url, protocolBinding: "JSONRPC", protocolVersion: "1.0" },
      ],
    }),
  );
}

export function history(tasks: Task[]) {
  const messages: Message[] = [];
  for (const t of tasks) {
    let at = time(created(t));
    const entries = [
      ...t.history,
      ...t.artifacts,
      ...(t.status?.message ? [t.status.message] : []),
    ];
    const ordered = entries
      .map((m) => {
        at = time(String(m.metadata?.[prefix + "timeline-position"])) || at;
        return {
          at,
          from: "role" in m && m.role === Role.ROLE_USER ? "you" : "agent",
          text: text(m.parts),
          thought: text(m.parts, true),
        };
      })
      .sort((a, b) => a.at - b.at);
    let summary = "";
    for (const { from, text, thought } of ordered) {
      if (from === "agent") summary += thought;
      if (!text.trim()) continue;
      if (from === "agent" && summary) {
        messages.push({ from, text, thought: summary });
        summary = "";
      } else messages.push({ from, text });
    }
  }
  return messages;
}

async function list(client: Transport, signal: AbortSignal, id?: string) {
  const tasks: Task[] = [];
  const seen = new Set<string>();
  let pageToken = "";
  do {
    const page = await client.listTasks(
      ListTasksRequest.fromJSON({
        pageToken,
        pageSize: 100,
        contextId: id,
        includeArtifacts: !!id,
      }),
      { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) },
    );
    tasks.push(
      ...page.tasks.filter((t) => t.contextId && (!id || t.contextId === id)),
    );
    pageToken = page.nextPageToken;
    if (seen.has(pageToken)) throw Error("Repeated task page");
    seen.add(pageToken);
  } while (pageToken);
  tasks.sort((a, b) => time(created(a)) - time(created(b)));
  if (id) return history(tasks);
  const sessions = new Map<string, Session>();
  for (const t of tasks) {
    const key = t.contextId;
    const s = sessions.get(key) ?? { id: key, started: created(t) };
    // Tasks are sorted by creation time. Target the exact turn shown in the list.
    const state = t.status?.state;
    s.state =
      state && state !== State.TASK_STATE_COMPLETED
        ? State[state]?.slice(11).toLowerCase().replaceAll("_", " ")
        : undefined;
    s.cancelTaskId =
      state &&
      [
        State.TASK_STATE_SUBMITTED,
        State.TASK_STATE_WORKING,
        State.TASK_STATE_INPUT_REQUIRED,
        State.TASK_STATE_AUTH_REQUIRED,
      ].includes(state)
        ? t.id
        : undefined;
    const prompt = t.history.find((m) => m.role === Role.ROLE_USER);
    if (prompt && !s.firstPrompt) s.firstPrompt = text(prompt.parts);
    const updated = t.status?.timestamp || created(t);
    if (!s.lastActive || time(updated) > time(s.lastActive))
      s.lastActive = updated;
    sessions.set(key, s);
  }
  return [...sessions.values()].sort(
    (a, b) => time(b.lastActive || "") - time(a.lastActive || ""),
  );
}

export async function turn(
  client: Transport,
  a: Extract<Action, { op: "chat" }>,
  signal: AbortSignal,
  emit: (event: ChatEvent) => void,
): Promise<Reply> {
  const request = SendMessageRequest.fromJSON({
    message: {
      messageId: crypto.randomUUID(),
      contextId: a.id || undefined,
      role: "ROLE_USER",
      parts: [{ text: a.text }],
    },
  });
  let taskId = "",
    id = a.id,
    output = "",
    thought = "",
    direct = false;
  const blocks = new Map<string, string>();
  function parts(items: Part[], block = "", append = false) {
    for (const p of items) {
      if (p.metadata?.[prefix + "part-type"] === "function_call") {
        const tool = p.content?.$case === "data" ? p.content.value?.name : "";
        emit({
          activity:
            typeof tool === "string" && tool
              ? "Using " + tool + "…"
              : "Using a tool…",
        });
      }
    }
    for (const thinking of [true, false]) {
      let delta = text(items, thinking);
      if (!delta) continue;
      const key = (thinking ? "thought:" : "answer:") + block;
      const prior = blocks.get(key) || "";
      if (block && !append && delta.startsWith(prior))
        delta = delta.slice(prior.length);
      if (!delta) continue;
      if (block) blocks.set(key, prior + delta);
      if (thinking) {
        thought += delta;
        emit({ thought });
      } else {
        if (!prior && output && !output.endsWith("\n")) delta = "\n" + delta;
        output += delta;
        emit({ delta });
      }
    }
  }
  try {
    for await (const { payload: p } of client.sendMessageStream(request, {
      signal,
    })) {
      if (!p) continue;
      id = p.value.contextId || id;
      if (p.$case === "message") {
        if (p.value.role !== Role.ROLE_USER) {
          parts(p.value.parts);
          direct = true;
        }
        continue;
      }
      taskId = (p.$case === "task" ? p.value.id : p.value.taskId) || taskId;
      if (p.$case === "artifactUpdate") {
        const ar = p.value.artifact;
        if (ar) parts(ar.parts, ar.artifactId, p.value.append);
        continue;
      }
      if (p.$case === "task")
        for (const ar of p.value.artifacts) parts(ar.parts, ar.artifactId);
      const status = p.value.status;
      if (!status) continue;
      const msg = status.message;
      if (
        [
          State.TASK_STATE_FAILED,
          State.TASK_STATE_REJECTED,
          State.TASK_STATE_CANCELED,
        ].includes(status.state)
      )
        return {
          id,
          output,
          error:
            (msg && text(msg.parts)) ||
            "Agent task " + State[status.state].slice(11).toLowerCase(),
        };
      if (
        msg &&
        msg.role !== Role.ROLE_USER &&
        (!output || text(msg.parts) !== output)
      )
        parts(msg.parts, msg.messageId);
      if (
        [
          State.TASK_STATE_COMPLETED,
          State.TASK_STATE_INPUT_REQUIRED,
          State.TASK_STATE_AUTH_REQUIRED,
        ].includes(status.state)
      ) {
        if (!output && status.state === State.TASK_STATE_AUTH_REQUIRED)
          output = "Authorization required.";
        return { id, output, thought, error: "" };
      }
    }
    if (direct) return { id, output, thought, error: "" };
    throw Error("Agent stream ended before completion. Check session history.");
  } catch (e) {
    if (signal.aborted) {
      if (!taskId || signal.reason !== "stop") throw e;
      try {
        const canceled = await client.cancelTask(
          CancelTaskRequest.fromJSON({ id: taskId }),
          { signal: AbortSignal.timeout(8000) },
        );
        if (canceled.status?.state === State.TASK_STATE_CANCELED)
          return { id, output, error: "Agent task canceled." };
      } catch {
        /* The remote task may have completed before cancellation. */
      }
      return {
        id,
        output,
        error: "Could not confirm cancellation. Check session history.",
      };
    }
    return { id, output, error: (e as Error).message };
  }
}
export async function chat(
  k: Cluster,
  a: Chat,
  emit: (event: ChatEvent) => void,
) {
  const client = await connectChat(
    k,
    a.scope.project,
    a.agent,
    a.op === "chat",
  );
  if (a.op === "cancelTask") {
    await client.cancelTask(CancelTaskRequest.fromJSON({ id: a.taskId }), {
      signal: AbortSignal.any([k.signal, AbortSignal.timeout(8000)]),
    });
    return;
  }
  return a.op === "chat"
    ? turn(client, a, k.signal, emit)
    : list(client, k.signal, a.op === "history" ? a.id : undefined);
}
