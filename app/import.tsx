import { useState } from "react";
import { parseChapters } from "../lib/chapters";
import type { Topic } from "../lib/model";
import { Btn, LinkOut } from "./ui";
import { submit, type Save } from "./forms";

export function ImportChapters({
  existing,
  save,
}: {
  existing: Topic[];
  save: Save;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [lines, setLines] = useState("");
  const [excluded, exclude] = useState<string[]>([]);
  const { topics, errors, skipped } = parseChapters(
    title,
    url,
    lines,
    existing,
  );
  const selected = topics.filter((topic) => !excluded.includes(topic.url));
  return (
    <form
      onSubmit={submit(() =>
        save({ type: "import", title, url, lines, excluded }),
      )}
    >
      <label>
        Episode name
        <input
          required
          maxLength={180}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Episode 35"
        />
      </label>
      <label>
        Episode link
        <input
          required
          type="url"
          maxLength={3500}
          placeholder="https://youtu.be/…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            exclude([]);
          }}
        />
      </label>
      <label>
        Chapters
        <textarea
          rows={5}
          required
          maxLength={25000}
          value={lines}
          onChange={(e) => {
            setLines(e.target.value);
            exclude([]);
          }}
          placeholder={
            "00:00 Introduction\n01:08 Coding agents vs. software factories"
          }
        />
      </label>
      {lines && errors.length > 0 && (
        <p className="over" role="alert">
          {errors[0]}
        </p>
      )}
      {skipped > 0 && (
        <p>
          {skipped} duplicate {skipped === 1 ? "chapter" : "chapters"} skipped.
        </p>
      )}
      {topics.map((t) => (
        <div key={t.url} className="between">
          <label className="group chapter">
            <input
              type="checkbox"
              checked={!excluded.includes(t.url)}
              onChange={(ev) =>
                exclude(
                  ev.target.checked
                    ? excluded.filter((u) => u !== t.url)
                    : [...excluded, t.url],
                )
              }
            />
            {t.title}
          </label>
          <LinkOut href={t.url}>{t.origin?.split(" · ").at(-1)}</LinkOut>
        </div>
      ))}
      <Btn
        type="submit"
        className="primary"
        disabled={!title.trim() || !selected.length || !!errors.length}
      >
        Import {selected.length} {selected.length === 1 ? "topic" : "topics"}
      </Btn>
    </form>
  );
}
