import React from "react";
import { CircleStop, SquarePen } from "lucide-react";
import type { Session } from "./api";
import { Button } from "./ui/button";

function lastActive(timestamp?: string) {
  if (!timestamp) return "";
  const time = new Date(timestamp);
  if (!Number.isFinite(time.getTime())) return "";
  const now = new Date();
  return time.toLocaleString(
    undefined,
    time.toDateString() === now.toDateString()
      ? { hour: "numeric", minute: "2-digit" }
      : {
          month: "short",
          day: "numeric",
          year:
            time.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
        },
  );
}

export function SessionList({
  sessions,
  active,
  cancel,
  open,
  close,
}: {
  sessions: Session[];
  active: string;
  cancel: (id: string, taskId: string) => void;
  open: (id: string) => void;
  close: () => void;
}) {
  return (
    <aside
      id="sessions"
      aria-label="Sessions"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <header>
        <h2>Sessions</h2>
        <Button
          size="icon-sm"
          variant="ghost"
          title="New session"
          aria-label="New session"
          onClick={() => open("")}
        >
          <SquarePen />
        </Button>
      </header>
      <div className="session-list">
        {!sessions.length && <p>No previous sessions</p>}
        {sessions.map((s) => {
          const prompt = s.firstPrompt?.trim() || "Untitled session";
          const timestamp = s.lastActive || s.started;
          const taskId = s.cancelTaskId;
          const date = lastActive(timestamp);
          return (
            <div className="session-row" key={s.id}>
              <button
                aria-current={active === s.id}
                title={prompt + " · " + s.id}
                onClick={() => open(s.id)}
              >
                <span>{prompt}</span>
                <small>
                  {s.state && s.state + " · "}
                  {date ? (
                    <time dateTime={timestamp}>{date}</time>
                  ) : (
                    "Session " + s.id.slice(-6)
                  )}
                </small>
              </button>
              {taskId && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title="Stop turn"
                  aria-label={"Stop turn for " + prompt}
                  onClick={() => {
                    if (
                      confirm(
                        "Stop the current turn? The session will remain available.",
                      )
                    )
                      cancel(s.id, taskId);
                  }}
                >
                  <CircleStop />
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
