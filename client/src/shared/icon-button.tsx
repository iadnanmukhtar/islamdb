import { Show, splitProps, type JSX } from "solid-js";
import { Icon } from "./icon";

type Props = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: string;
  count?: number;
  hideZero?: boolean;
};

export function IconButton(props: Props) {
  const [p, button] = splitProps(props, ["label", "icon", "title", "children", "count", "hideZero"]);
  return <button type="button" {...button} data-action-count={p.count} aria-label={p.label} title={p.title ?? p.label}>
    <Icon name={p.icon} />{p.children}
    <Show when={p.count != null && (!p.hideZero || p.count !== 0)}>{" "}<span>{p.count}</span></Show>
  </button>;
}
