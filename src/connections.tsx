import { Field } from "./ui/dialog";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type { ConnectionList, ManagedConnection } from "./api";
import type { SettingsPage } from "./tenant-settings";
import { ResourceList, useWatchedList, type Edit } from "./resource-list";
import { Button } from "./ui/button";

function ConnectionFields({
  connectors,
  tenant,
}: {
  connectors: NonNullable<ConnectionList["connectors"]>;
  tenant: string;
}) {
  const [selected, select] = useState(connectors[0]);
  return (
    <>
      <Field label="Connector" help={selected.description}>
        <select
          name="connector"
          onChange={(e) => select(connectors[e.target.selectedIndex])}
        >
          {connectors.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </Field>
      <label>
        Connection name
        <input
          key={selected.name}
          name="name"
          required
          defaultValue={tenant + "-" + selected.name}
        />
      </label>
      {selected.type === "cloudevents" && (
        <Field
          label="Token secret name"
          help="Use the name of the secret your platform administrator created."
        >
          <input name="tokenSecret" required />
        </Field>
      )}
      {selected.type === "slack" && (
        <label>
          Slack workspace ID (optional)
          <input name="teamID" placeholder="T012AB3C4" />
        </label>
      )}
    </>
  );
}
export function Connections({ scope, ...props }: SettingsPage) {
  const [edit, setEdit] = useState<Edit<ManagedConnection>>();
  const list = useWatchedList({ op: "listConnections", scope });
  return (
    <ResourceList<ManagedConnection, ConnectionList>
      {...props}
      edit={edit}
      setEdit={setEdit}
      title="Connections"
      noun="connection"
      description="Shared by all projects in this tenant."
      {...list}
      canAdd={(data) =>
        !data.connectors
          ? "Could not load connectors."
          : !data.connectors.length
            ? "No connectors available."
            : ""
      }
      details={(c) => (
        <>
          {[c.connector, c.account, c.status].filter(Boolean).join(" · ")}
          {c.webhook && <p className="select-text">Webhook · {c.webhook}</p>}
          {c.installHost && <p>{c.installHost}</p>}
        </>
      )}
      actions={(connection, run) =>
        connection.installHost && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              run(() =>
                window.airo.request({
                  op: "installConnection",
                  scope,
                  connection,
                }),
              )
            }
          >
            <ExternalLink />
            {connection.status === "Ready" ? "Reinstall" : "Install"}
          </Button>
        )
      }
      fields={(data) => (
        <ConnectionFields connectors={data.connectors!} tenant={scope.tenant} />
      )}
      warning="Triggers and MCP servers across the tenant may stop working."
      save={(edit, form) =>
        edit.kind === "create"
          ? window.airo.request({
              op: "createConnection",
              scope,
              name: String(form.get("name")).trim(),
              connector: String(form.get("connector")),
              tokenSecret: String(form.get("tokenSecret") ?? "").trim(),
              teamID: String(form.get("teamID") ?? "").trim(),
            })
          : window.airo.request({
              op: "deleteConnection",
              scope,
              connection: edit.item,
            })
      }
    />
  );
}
