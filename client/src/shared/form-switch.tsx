import { splitProps, type JSX } from "solid-js";

type Props = JSX.InputHTMLAttributes<HTMLInputElement> & {
  wrapperClass?: string;
  leadingLabel?: string;
  children?: JSX.Element;
};

export function FormSwitch(props: Props) {
  const [p, input] = splitProps(props, ["wrapperClass", "leadingLabel", "children", "title", "class"]);
  return <label class={"form-check form-switch " + (p.wrapperClass || "")} title={p.title}>
    {p.leadingLabel}
    <input type="checkbox" class={"form-check-input " + (p.class || "")} {...input} />
    {p.children && <span class="form-check-label">{p.children}</span>}
  </label>;
}
