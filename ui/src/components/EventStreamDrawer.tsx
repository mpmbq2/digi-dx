import type { EventLogItem } from "../types";
import { SlideOverDrawer } from "./Overlay";

interface Props {
  events: EventLogItem[];
  actor: string;
  isOpen: boolean;
  onClose: () => void;
}

export function EventStreamDrawer({ events, actor, isOpen, onClose }: Props) {
  return (
    <SlideOverDrawer
      isOpen={isOpen}
      title={`Live Daemon Event Stream (${events.length})`}
      subtitle={`Actor: ${actor}`}
      onClose={onClose}
      testId="event-stream-drawer"
    >
      {events.length === 0 ? (
        <p class="muted">Waiting for WebSocket frames...</p>
      ) : (
        <ul class="event-log">
          {events.map((ev) => (
            <li key={ev.id} class="event-row mono">
              <span class="event-time">{ev.at}</span>
              <span class="event-kind">{ev.kind}</span>
              <span class="event-summary">{ev.summary}</span>
            </li>
          ))}
        </ul>
      )}
    </SlideOverDrawer>
  );
}
