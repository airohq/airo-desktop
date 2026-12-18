import React, { useState } from "react";
import { Bot, SquareTerminal, Sun } from "lucide-react";
import type { Harness, Workspace } from "./api";
import { ModelFields } from "./model-fields";

function identity(h: Harness) {
  switch (h.kind) {
    case "claude":
      return { title: "Claude Code", Icon: Sun };
    case "codex":
      return { title: "Codex", Icon: SquareTerminal };
    case "kagent":
      return { title: "Kagent", Icon: Bot };
    default:
      return { title: h.name, Icon: Bot };
  }
}

export function HarnessFields({
  harnesses,
  models,
  harness,
  changeHarness,
  model,
  changeModel,
  local,
}: Pick<Workspace, "harnesses" | "models"> & {
  harness?: string;
  changeHarness?: (name: string) => void;
  model?: string;
  changeModel?: (name: string) => void;
  local?: boolean;
}) {
  const [draft, setDraft] = useState(harnesses?.find((h) => h.preferred)?.name);
  const value = harness ?? draft;
  const selected = harnesses?.find((h) => h.name === value);
  const compatible =
    selected && models
      ? models.filter((m) => selected.models.includes(m.name))
      : models;
  return (
    <>
      {local || !harnesses?.length ? (
        <p className="hint">
          {harness && "Harness · " + harness + " · "}
          {local
            ? "Local relay"
            : harnesses
              ? "No harnesses available in this project."
              : "Couldn’t load harnesses. Refresh the workspace to retry."}
        </p>
      ) : (
        <fieldset className="harness-fields">
          <legend>Harness</legend>
          {harnesses.map((h) => {
            const { title, Icon } = identity(h);
            return (
              <label key={h.name}>
                <input
                  type="radio"
                  name="harness"
                  value={h.name}
                  checked={value === h.name}
                  required
                  onChange={() => (changeHarness ?? setDraft)(h.name)}
                />
                <Icon aria-hidden="true" size={23} />
                <strong>{title}</strong>
                {title !== h.name && <code>{h.name}</code>}
              </label>
            );
          })}
        </fieldset>
      )}
      {harness && harnesses?.length && !selected ? (
        <p className="hint">Current harness · {harness} (unavailable)</p>
      ) : null}
      {selected && models && !compatible?.length ? (
        <p className="hint">
          {selected.byo
            ? "This harness can run without a project model."
            : "No compatible models available for this harness."}
        </p>
      ) : (
        <ModelFields
          key={changeModel ? "edit" : value}
          models={compatible}
          value={model}
          change={changeModel}
        />
      )}
    </>
  );
}
