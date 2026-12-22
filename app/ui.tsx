import { Button } from "@devin/ds-kit";
import {
  useEffect,
  useRef,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import {
  X,
  Mic,
  Newspaper,
  Layers,
  MessagesSquare,
  Lightbulb,
  Flag,
  AudioLines,
} from "lucide-react";
import { kinds, type Host } from "../lib/model";
export function Btn({
  children,
  className = "",
  type = "button",
  ...props
}: Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children" | "className" | "disabled" | "type" | "title" | "aria-label"
> & { onClick?: () => void }) {
  return (
    <Button
      variant="secondary"
      type={type}
      className={"btn " + className}
      {...props}
    >
      {children}
    </Button>
  );
}
export function Avatar({
  host,
  active = false,
}: {
  host: Host;
  active?: boolean;
}) {
  return (
    <span
      className={"avatar " + host + (active ? " active" : "")}
      aria-label={host}
      title={host + (active ? " online" : "")}
    >
      {host[0]}
    </span>
  );
}
export function Kind({ kind }: { kind: string }) {
  const idx = kinds.indexOf(kind);
  const Icon =
    [Mic, Newspaper, Layers, MessagesSquare, Lightbulb, Flag][idx] ||
    AudioLines;
  return (
    <span className={"kind c" + idx}>
      <Icon size={18} />
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="between">
        <h2>{title}</h2>
        <Btn className="icon" aria-label="Close" onClick={close}>
          <X />
        </Btn>
      </div>
      {children}
    </dialog>
  );
}
export async function request(data: unknown) {
  const response = await fetch("/api/studio", {
    method: "POST",
    headers: { "content-type": "application/json", "x-promptcast": "1" },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}
export function LinkOut({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
