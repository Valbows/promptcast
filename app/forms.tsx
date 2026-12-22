import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  balance,
  hosts,
  kinds,
  minutes,
  slot,
  slotOf,
  type Slot,
  type Format,
  type Episode,
  type Segment,
  type Topic,
  type Host,
  positions,
  takeKey,
  details,
  topicOf,
} from "../lib/model";
import { Btn } from "./ui";

export type Save = (data: Record<string, unknown>) => Promise<void>;
export function submit(fn: (f: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    fn(new FormData(event.currentTarget));
  };
}
export function val(f: FormData, key: string) {
  return String(f.get(key) || "").trim();
}
function SlotFields({
  item,
  update,
}: {
  item: Slot;
  update: (s: Slot) => void;
}) {
  return (
    <div className="slot">
      <label>
        Type
        <select
          value={item.kind}
          onChange={(e) => update({ ...item, kind: e.target.value })}
        >
          {kinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Minutes
        <input
          required
          type="number"
          min="1"
          max="600"
          value={item.minutes || ""}
          onChange={(e) => update({ ...item, minutes: Number(e.target.value) })}
        />
      </label>
      <label>
        Lead
        <select
          value={item.lead}
          onChange={(e) => update({ ...item, lead: e.target.value as Host })}
        >
          {hosts.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
      </label>
      <label className="group">
        <input
          type="checkbox"
          checked={item.locked}
          onChange={(e) => update({ ...item, locked: e.target.checked })}
        />
        Fixed
      </label>
    </div>
  );
}
export function FormatEditor({ base, save }: { base: Format; save: Save }) {
  const [slots, set] = useState(base.slots);
  const [target, goal] = useState(base.target);
  const balanced = balance(slots, target);
  return (
    <form
      onSubmit={submit((f) =>
        save({ type: "format", title: val(f, "title"), slots, target }),
      )}
    >
      <label>
        Format name
        <input
          name="title"
          required
          maxLength={180}
          defaultValue={base.title}
        />
      </label>
      <label>
        Target minutes
        <input
          type="number"
          required
          min={1}
          max={600}
          value={target || ""}
          onChange={(e) => goal(Number(e.target.value))}
        />
      </label>
      {slots.map((s, i) => (
        <div key={i} className="slotrow">
          <SlotFields
            item={s}
            update={(v) => set(slots.map((a, j) => (j === i ? v : a)))}
          />
          <Btn
            className="icon"
            aria-label="Remove slot"
            disabled={slots.length === 1}
            onClick={() => set(slots.filter((_, j) => j !== i))}
          >
            <Trash2 />
          </Btn>
        </div>
      ))}
      <div className="group">
        <Btn onClick={() => set([...slots, slot("Discussion", 5)])}>
          <Plus />
          Add slot
        </Btn>
        <Btn
          disabled={!balanced}
          onClick={() =>
            set(slots.map((s, i) => ({ ...s, minutes: balanced![i] })))
          }
        >
          Rebalance
        </Btn>
        <b>
          {minutes(slots)} / {target} min
        </b>
      </div>
      <Btn
        type="submit"
        className="primary"
        disabled={minutes(slots) !== target}
      >
        Save format
      </Btn>
    </form>
  );
}
export function NewEpisode({
  formats,
  save,
  format,
}: {
  formats: Format[];
  save: Save;
  format?: Format;
}) {
  const [fmt, choose] = useState(format || formats[0]);
  const [target, setTarget] = useState(fmt.target);
  const allocation =
    target === fmt.target
      ? fmt.slots.map((s) => s.minutes)
      : balance(fmt.slots, target);
  return (
    <form
      onSubmit={submit((f) =>
        save({
          type: "create",
          title: val(f, "title"),
          target,
          slots: fmt.slots.map((s, i) => ({ ...s, minutes: allocation![i] })),
        }),
      )}
    >
      <label>
        Episode title
        <input
          name="title"
          required
          maxLength={180}
          placeholder="What are you talking about?"
        />
      </label>
      <label>
        Show format
        <select
          value={fmt.id}
          onChange={(e) => {
            const next = formats.find((x) => x.id === e.target.value)!;
            choose(next);
            setTarget(next.target);
          }}
        >
          {formats.map((f) => (
            <option value={f.id} key={f.id}>
              {f.title} · {f.target} min
            </option>
          ))}
        </select>
      </label>
      <label>
        Target minutes
        <input
          type="number"
          required
          min={1}
          max={600}
          value={target || ""}
          onChange={(e) => setTarget(Number(e.target.value))}
        />
      </label>
      {allocation ? (
        fmt.slots.map((s, i) => (
          <div key={i} className="between">
            <span>
              {s.kind} · {s.lead}
            </span>
            <b>{allocation[i]} min</b>
          </div>
        ))
      ) : (
        <p>Choose a longer runtime or another format to fit fixed segments.</p>
      )}
      <Btn className="primary" type="submit" disabled={!allocation}>
        Create episode
      </Btn>
    </form>
  );
}
export function SegmentForm({
  episode,
  original,
  topic,
  selected,
  save,
  move,
  remove,
}: {
  episode: Episode;
  original?: Segment;
  selected: string;
  topic?: Topic;
  save: Save;
  move: (delta: number) => void;
  remove: () => void;
}) {
  const emptySlots = topic
    ? episode.segments.filter(
        (s) =>
          s.title === s.kind &&
          !s.cue &&
          !s.script &&
          !s.evidence.length &&
          !Object.keys(s.takes).length,
      )
    : [];
  const first = emptySlots.find((x) => x.id === selected) || emptySlots[0];
  const [destination, choose] = useState(first?.id || "");
  const target = original || emptySlots.find((x) => x.id === destination);
  const [item, set] = useState(target ? slotOf(target) : slot("Discussion", 5));
  const start = topic || original;
  const idx = original
    ? episode.segments.findIndex((a) => a.id === original.id)
    : -1;
  return (
    <form
      onSubmit={submit((f) =>
        save({
          type: target ? "edit" : "add",
          episode: episode.id,
          segment: target?.id,
          before: target ? details(target) : "",
          fill: Boolean(destination),
          slot: item,
          topic: topicOf({
            title: val(f, "title"),
            cue: val(f, "cue"),
            url: val(f, "url"),
            origin: start?.origin,
          }),
        }),
      )}
    >
      {emptySlots.length > 0 && (
        <label>
          Destination
          <select
            value={destination}
            onChange={(ev) => {
              const next = emptySlots.find((x) => x.id === ev.target.value);
              choose(ev.target.value);
              set(next ? slotOf(next) : slot("Discussion", 5));
            }}
          >
            {emptySlots.map((x) => (
              <option key={x.id} value={x.id}>
                Segment {episode.segments.indexOf(x) + 1} · {x.kind} ·{" "}
                {x.minutes} min
              </option>
            ))}
            <option value="">Add a new segment</option>
          </select>
        </label>
      )}
      <label>
        Topic
        <input
          name="title"
          maxLength={180}
          required
          defaultValue={start?.title}
        />
      </label>
      <label>
        Discussion question
        <textarea name="cue" defaultValue={start?.cue} rows={3} />
      </label>
      <SlotFields item={item} update={set} />
      <label>
        Original episode or source link
        <input
          name="url"
          type="url"
          placeholder="https://"
          defaultValue={start?.url}
        />
      </label>
      {original && (
        <div className="group">
          <Btn disabled={!idx} onClick={() => move(-1)}>
            <ArrowUp />
            Move up
          </Btn>
          <Btn
            disabled={idx === episode.segments.length - 1}
            onClick={() => move(1)}
          >
            <ArrowDown />
            Move down
          </Btn>
          <Btn
            className="danger"
            disabled={episode.segments.length === 1}
            onClick={remove}
          >
            Remove
          </Btn>
        </div>
      )}
      <Btn type="submit" className="primary">
        {original ? "Save segment" : "Add to rundown"}
      </Btn>
    </form>
  );
}
export function TakeForm({
  segment: s,
  host,
  save,
  initial,
}: {
  segment: Segment;
  host: Host;
  save: Save;
  initial?: string;
}) {
  const t = s.takes[host];
  const [position, set] = useState(initial || t?.position || "");
  return (
    <form
      onSubmit={submit((f) =>
        save({
          type: "take",
          position,
          summary: val(f, "summary"),
          before: takeKey(s, host),
        }),
      )}
    >
      <div className="group">
        {positions.map((p) => (
          <Btn
            key={p}
            className={position === p ? "selected" : ""}
            onClick={() => set(p)}
          >
            {p}
          </Btn>
        ))}
      </div>
      <label>
        Position
        <input
          required
          maxLength={180}
          value={position}
          onChange={(e) => set(e.target.value)}
          placeholder="Choose above or write your own"
        />
      </label>
      <label>
        Shared take
        <textarea
          name="summary"
          rows={5}
          defaultValue={t?.summary}
          placeholder="What’s your argument? Your cohost can see this."
        />
      </label>
      <Btn type="submit" className="primary">
        Save take
      </Btn>
    </form>
  );
}
