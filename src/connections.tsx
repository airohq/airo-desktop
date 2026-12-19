import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type { ConnectionList, ManagedConnection } from "./api";
import type { SettingsPage } from "./tenant-settings";
import { ResourceList } from "./resource-list";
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
      <label>
        Connector
        <select
          name="connector"
          onChange={(e) => select(connectors[e.target.selectedIndex])}
        >
          {connectors.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      {selected.description && (
        <p className="text-(--muted)">{selected.description}</p>
      )}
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
        <label>
          Token secret name
          <input
            name="tokenSecret"
            required
            placeholder="Secret created by your platform administrator"
          />
        </label>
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
  return (
    <ResourceList<ManagedConnection, ConnectionList>
      {...props}
      title="Connections"
      noun="connection"
      description="Shared by all projects in this tenant. Refresh after installing to check the account."
      load={() => window.airo.request({ op: "listConnections", scope })}
      canAdd={(data) =>
        !data.connectors
          ? "Could not load connectors. Refresh to try again."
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
