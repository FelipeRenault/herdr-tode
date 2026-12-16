// Ctrl-click on a file path in a terminal: the file opens in the tode of that terminal's space.
import { exec, layout, shared, setShared, spaces } from "herdr";
import { CARD, INBOX_KEY, findNode, linkPosition, opensElsewhere, withRequest } from "./core.js";

const IS_FILE = '[ -f "$1" ]';

export async function handleLink(click) {
  const { link, source } = click;
  // Without the tode card there is no controller copy to serve the request: another layout.
  if (link.kind !== "file" || !link.path || source.machine || !findNode(layout(), CARD)) {
    return "pass";
  }
  if (opensElsewhere(link.path)) {
    return "pass";
  }
  // Herdr also offers paths that are missing and folders; those keep its own opener.
  const isFile = await exec("sh", ["-c", IS_FILE, "tode-link", link.path]).catch(() => null);
  if (isFile?.code !== 0) {
    return "pass";
  }
  const space = source.space ?? spaces().find((candidate) => candidate.active)?.id;
  if (!space) {
    return "pass";
  }
  const position = linkPosition(link);
  setShared(INBOX_KEY, withRequest(shared(INBOX_KEY), { kind: "open", space, path: link.path, ...(position ?? {}) }, Date.now()));
  return "handled";
}
