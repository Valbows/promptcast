import type { Host, Episode } from "./model";

function read(key: string) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return undefined;
  }
}
function remember(key: string, value: string) {
  try {
    if (value) window.sessionStorage.setItem(key, value);
    else window.sessionStorage.removeItem(key);
  } catch {
    // The reader still works when the browser blocks tab storage.
  }
}

export function resumeReader(host: Host, episodes: Episode[]) {
  const recording = read("reader:" + host);
  return recording
    ? episodes.find((e) => e.live?.recording === recording)
    : undefined;
}
export function rememberReader(host: Host, recording?: string) {
  remember("reader:" + host, recording || "");
}
export function notesHidden(host: Host) {
  const preference = read("hideNotes:" + host);
  return preference === undefined || preference === "yes";
}
export function setNotesHidden(host: Host, hide: boolean) {
  remember("hideNotes:" + host, hide ? "yes" : "no");
}
