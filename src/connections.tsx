import { Field } from "./ui/dialog";
import { useState } from "react";
import type { ConnectionList, ManagedConnection } from "./api";
import type { SettingsPage } from "./tenant-settings";
import { ResourceList, useWatchedList } from "./resource-list";

function ConnectionFields({
  connectors,
  tenant,
  item,
}: {
  connectors: NonNullable<ConnectionList["connectors"]>;
  tenant: string;
  item?: ManagedConnection;
}) {
  const [options] = useState(connectors);
  const [selected, select] = useState(
    connectors.find((c) => c.name === item?.connector) ?? connectors[0],
  );
  return (
    <>
      <Field label="Connector" help={selected.description}>
        <select
          name="connector"
          value={selected.name}
          disabled={!!item}
          onChange={(e) => select(options[e.target.selectedIndex])}
        >
          {options.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </Field>
      {!item && (
        <label>
          Connection name
          <input
            key={selected.name}
            name="name"
            required
            defaultValue={tenant + "-" + selected.name}
          />
        </label>
      )}
      {selected.type === "cloudevents" && (
        <Field
          label="Token secret name"
          help="Use the name of the secret your platform administrator created."
        >
          <input name="tokenSecret" defaultValue={item?.tokenSecret} required />
        </Field>
      )}
      {selected.type === "slack" && (
        <label>
          Slack workspace ID (optional)
          <input
            name="teamID"
            defaultValue={item?.teamID}
            pattern="[A-Z0-9]+"
            placeholder="T012AB3C4"
          />
        </label>
      )}
    </>
  );
}
export function Connections(props: SettingsPage) {
  const { scope } = props;
  const { data, watchError } = useWatchedList({ op: "listConnections", scope });
  const connector = (c: ManagedConnection) =>
    data?.connectors?.find((x) => x.name === c.connector);
  return (
    <ResourceList<ManagedConnection>
      {...props}
      title="Connections"
      noun="connection"
      items={data?.items}
      watchError={watchError}
      blocked={
        data &&
        (!data.connectors
          ? "Could not load connectors."
          : !data.connectors.length
            ? "No connectors available."
            : "")
      }
      summary={(c) => ({
        type: c.connector,
        status: c.status,
        note: c.account,
      })}
      details={(c) => [
        ["Connector", c.connector],
        ["Status", c.status],
        ["Account", c.account],
        [
          "Slack workspace ID",
          connector(c)?.type === "slack"
            ? c.teamID || "Any workspace"
            : undefined,
        ],
        ["Token secret name", c.tokenSecret],
        ["Webhook", c.webhook],
        ["Installation host", c.installHost],
      ]}
      editable={(c) =>
        ["slack", "cloudevents"].includes(connector(c)?.type ?? "")
      }
      secondary={(connection) =>
        connection.installHost
          ? {
              label: connection.status === "Ready" ? "Reinstall" : "Install",
              openInBrowser: () =>
                window.airo.request({
                  op: "installConnection",
                  scope,
                  connection,
                }),
            }
          : undefined
      }
      fields={(item) => (
        <ConnectionFields
          connectors={data!.connectors!}
          tenant={scope.tenant}
          item={item}
        />
      )}
      warning="Triggers and MCPs across the tenant may stop working."
      save={(change, form) => {
        const tokenSecret = String(form.get("tokenSecret") ?? "").trim();
        const teamID = String(form.get("teamID") ?? "").trim();
        if (change.kind === "create")
          return window.airo.request({
            op: "createConnection",
            scope,
            name: String(form.get("name")).trim(),
            connector: String(form.get("connector")),
            tokenSecret,
            teamID,
          });
        if (change.kind === "edit")
          return window.airo.request({
            op: "updateConnection",
            scope,
            connection: change.item,
            tokenSecret,
            teamID,
          });
        if (change.kind === "delete")
          return window.airo.request({
            op: "deleteConnection",
            scope,
            connection: change.item,
          });
        throw Error("Unsupported connection action.");
      }}
    />
  );
}
