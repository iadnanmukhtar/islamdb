import { splitProps, type JSX } from "solid-js";
import { Icon } from "./icon";

type Props = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: string;
};

export function IconButton(props: Props) {
  const [p, button] = splitProps(props, ["label", "icon", "title", "children"]);
  return <button type="button" {...button} aria-label={p.label} title={p.title ?? p.label}>
    <Icon name={p.icon} />{p.children}
  </button>;
}
