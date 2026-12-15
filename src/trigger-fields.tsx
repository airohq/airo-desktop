import React, { useState } from "react";
import type { TriggerConnection } from "./api";

export function TriggerFields({
  connections,
}: {
  connections: TriggerConnection[];
}) {
  const [index, select] = useState(0);
  const connection = connections[index];
  return (
    <>
      <label>
        Connection
        <select
          name="connection"
          onChange={(e) => select(e.target.selectedIndex)}
        >
          {connections.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <EventFields key={connection.name} connection={connection} />
    </>
  );
}

function EventFields({ connection }: { connection: TriggerConnection }) {
  const { presets, reply } = connection;
  const [custom, setCustom] = useState(!presets.length);
  return (
    <>
      {presets.length > 0 && (
        <label>
          Event
          <select
            name="event"
            required
            defaultValue=""
            onChange={(e) => setCustom(e.target.value === "custom-filter")}
          >
            <option value="" disabled>
              Choose an event
            </option>
            {presets.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} · {p.description}
              </option>
            ))}
            <option value="custom-filter">Custom filter</option>
          </select>
        </label>
      )}
      {custom && (
        <label>
          Event filter (CEL)
          <input
            name="filter"
            required
            pattern=".*\S.*"
            placeholder={'event.type == "build.failed"'}
          />
        </label>
      )}
      <label>
        Replies
        <select name="reply">
          <option value="">
            Connection default{reply && " (" + reply.default + ")"}
          </option>
          {reply?.modes
            .filter((mode) => mode !== "none")
            .map((mode) => (
              <option key={mode}>{mode}</option>
            ))}
          <option value="none">No replies</option>
        </select>
      </label>
    </>
  );
}
