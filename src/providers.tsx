import { Field } from "./ui/dialog";
import { useState } from "react";
import type { Provider } from "./api";
import { ResourceList, useWatchedList } from "./resource-list";
import type { SettingsPage } from "./tenant-settings";

function ProviderFields({ tenant, item }: { tenant: string; item?: Provider }) {
  const [type, setType] = useState(item?.type ?? "OpenAI");
  return (
    <>
      {!item && (
        <Field
          label="Provider name"
          help={`Airo adds the ${tenant}- prefix automatically.`}
        >
          <input
            autoFocus
            name="name"
            required
            pattern="[a-z0-9][a-z0-9\-]*"
            placeholder="production"
          />
        </Field>
      )}
      <label>
        Provider type
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option>OpenAI</option>
          <option>Anthropic</option>
          <option value="OpenAICompatible">OpenAI compatible</option>
          <option>Jev</option>
        </select>
      </label>
      {(type === "OpenAICompatible" || type === "Anthropic") && (
        <label key={type}>
          HTTPS base URL{type === "Anthropic" && " (optional)"}
          <input
            name="baseURL"
            type="url"
            pattern="https://.+"
            required={type === "OpenAICompatible"}
            defaultValue={item?.type === type ? item.baseURL : ""}
            placeholder={
              type === "Anthropic"
                ? "https://api.anthropic.com"
                : "https://example.com/v1"
            }
          />
        </label>
      )}
      {item && (
        <p className="hint">
          Changes affect every project using this provider. Only use an endpoint
          you trust with provider credentials.
        </p>
      )}
    </>
  );
}

function status(item: Provider) {
  return item.ready
    ? "Ready"
    : item.reason === "CredentialsRequired"
      ? "API key required"
      : item.reason || "Pending";
}
const typeName = (item: Provider) =>
  item.type === "OpenAICompatible" ? "OpenAI compatible" : item.type;
export function Providers(props: SettingsPage) {
  const { scope } = props;
  const { data, watchError } = useWatchedList({ op: "providers", scope });
  return (
    <ResourceList<Provider>
      {...props}
      title="Model providers"
      noun="model provider"
      items={data}
      watchError={watchError}
      summary={(p) => ({
        type: typeName(p),
        status: status(p),
        note: p.models + " " + (p.models === 1 ? "model" : "models"),
      })}
      details={(p) => [
        ["Provider type", typeName(p)],
        ["Status", status(p)],
        ["Models", String(p.models)],
        ["Base URL", p.baseURL],
      ]}
      secondary={(p) => ({ label: p.ready ? "Rotate key" : "Set API key" })}
      fields={(item, keyForm) =>
        keyForm && item ? (
          <>
            <p>
              {item.name} · {typeName(item)}
            </p>
            {item.baseURL && <p>{item.baseURL}</p>}
            <Field
              label="API key"
              help="Saving replaces the existing key for every project in this tenant."
            >
              <input
                autoFocus
                type="password"
                autoComplete="new-password"
                name="apiKey"
                required
              />
            </Field>
          </>
        ) : (
          <ProviderFields item={item} tenant={scope.tenant} />
        )
      }
      warning={`Deleting this provider can interrupt agents using its models in any project in ${scope.tenant}.`}
      save={(change, data) => {
        const field = (key: string) => String(data.get(key) ?? "").trim();
        const spec = { type: field("type"), baseURL: field("baseURL") };
        switch (change.kind) {
          case "create":
            return window.airo.request({
              op: "createProvider",
              scope,
              name: field("name"),
              ...spec,
            });
          case "edit":
            return window.airo.request({
              op: "updateProvider",
              scope,
              provider: change.item,
              ...spec,
            });
          case "delete":
            return window.airo.request({
              op: "deleteProvider",
              scope,
              provider: change.item,
            });
          case "key":
            return window.airo.request({
              op: "setupProvider",
              scope,
              provider: change.item,
              apiKey: field("apiKey"),
            });
        }
      }}
    />
  );
}
