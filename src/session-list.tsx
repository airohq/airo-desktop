import React from "react";
import { SquarePen } from "lucide-react";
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
  open,
  close,
}: {
  sessions: Session[];
  active: string;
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
          const date = lastActive(timestamp);
          return (
            <button
              key={s.id}
              aria-current={active === s.id}
              title={prompt + " · " + s.id}
              onClick={() => open(s.id)}
            >
              <span>{prompt}</span>
              <small>
                {date ? (
                  <time dateTime={timestamp}>{date}</time>
                ) : (
                  "Session " + s.id.slice(-6)
                )}
              </small>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
