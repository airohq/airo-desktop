import { Field } from "./ui/dialog";
import React, { useState } from "react";
import type { ModelConfig } from "./api";

export function ModelFields({
  models,
  value,
  change,
}: {
  models: ModelConfig[] | null;
  value?: string;
  change?: (name: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const name = value ?? draft;
  const choose = change ?? setDraft;
  const current = models?.find((m) => m.name === name);
  const placeholder = value === undefined ? "Project default" : "No model";
  if (!models?.length)
    return value === undefined ? (
      <Field
        label="Model (optional)"
        help="Leave blank to use the project default."
      >
        <input name="model" />
      </Field>
    ) : (
      <p className="hint">
        {models
          ? "No models configured for this project."
          : "Couldn’t load project models. Refresh the workspace to retry."}
      </p>
    );
  const providers = [...new Set(models.map((m) => m.provider))].sort();
  const provider = current?.provider ?? "";
  const options = models.filter((m) => m.provider === provider);
  return (
    <div className="model-fields">
      <label>
        Provider
        <select
          value={provider}
          onChange={(e) => {
            const next = models.find((m) => m.provider === e.target.value);
            choose(next?.name ?? "");
          }}
        >
          {(!current || value === undefined) && (
            <option value="" disabled={value !== undefined}>
              {name && !current ? "Unknown provider" : placeholder}
            </option>
          )}
          {providers.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        Model
        <select
          name="model"
          value={name}
          disabled={!current}
          onChange={(e) => choose(e.target.value)}
        >
          {!current && <option value={name}>{name || placeholder}</option>}
          {options.map((m) => (
            <option key={m.name} value={m.name}>
              {m.model === m.name ? m.name : m.model + " · " + m.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
