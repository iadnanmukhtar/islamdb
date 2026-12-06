import { createMemo, Show } from "solid-js";
import { formatActivityTime } from "../../../shared/activity-time";

export function ActivityTime(p: { timestamp?: string | number; publicationDate?: string; class?: string }) {
  const time = createMemo(() => formatActivityTime(p.timestamp, p.publicationDate));
  return <Show when={time()}>{posted =>
    <time class={p.class} datetime={posted().datetime} title={posted().title}>{posted().label}</time>
  }</Show>;
}
