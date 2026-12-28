import type { Statement, TapeDocument } from "./ast.js";
import { formatBytes, formatDuration } from "./units.js";
import { quoteTape } from "./selector.js";

export function printStatement(statement: Statement): string {
  switch (statement.type) {
    case "output":
      return `Output ${statement.files.join(" ")}`;
    case "set":
      return `Set ${statement.key} ${statement.value}`;
    case "goto":
      return `Goto ${statement.url}`;
    case "click": {
      const exact = statement.exact !== undefined ? ` exact=${statement.exact}` : "";
      const nth = statement.nth !== undefined ? ` nth=${statement.nth}` : "";
      const waitUrl = statement.waitUrl !== undefined ? ` wait-url=${quoteTape(statement.waitUrl)}` : "";
      const wait = statement.waitTarget !== undefined ? ` wait=${quoteTape(statement.waitTarget)}` : "";
      const timeout = statement.waitTimeoutMs !== undefined ? ` timeout=${formatDuration(statement.waitTimeoutMs)}` : "";
      return `Click ${quoteTape(statement.target)}${exact}${nth}${waitUrl}${wait}${timeout}`;
    }
    case "type": {
      const delay = statement.delayMs !== undefined ? ` ${formatDuration(statement.delayMs)}` : "";
      if (statement.target) return `Type ${quoteTape(statement.target)} ${quoteTape(statement.text)}${delay}`;
      return `Type ${quoteTape(statement.text)}${delay}`;
    }
    case "key":
      return `Key ${statement.key}`;
    case "hover": {
      const exact = statement.exact !== undefined ? ` exact=${statement.exact}` : "";
      const nth = statement.nth !== undefined ? ` nth=${statement.nth}` : "";
      return `Hover ${quoteTape(statement.target)}${exact}${nth}`;
    }
    case "scroll": {
      const target = statement.target ? `${quoteTape(statement.target)} ` : "";
      return `Scroll ${target}${statement.direction} ${statement.amount}`;
    }
    case "wait": {
      if (statement.text) {
        const timeout = statement.timeoutMs !== undefined ? ` ${formatDuration(statement.timeoutMs)}` : "";
        return `Wait text=${quoteTape(statement.text)}${timeout}`;
      }
      if (statement.target) {
        const timeout = statement.timeoutMs !== undefined ? ` ${formatDuration(statement.timeoutMs)}` : "";
        return `Wait ${quoteTape(statement.target)}${timeout}`;
      }
      return `Wait ${formatDuration(statement.timeoutMs ?? 0)}`;
    }
    case "sleep":
      return `Sleep ${formatDuration(statement.ms)}`;
    case "zoom":
      return `Zoom ${quoteTape(statement.target)} ${statement.scale} ${formatDuration(statement.durationMs)}`;
    case "highlight":
      return `Highlight ${quoteTape(statement.target)} ${formatDuration(statement.durationMs)}`;
    case "drag":
      return `Drag ${quoteTape(statement.from)} ${quoteTape(statement.to)} ${formatDuration(statement.durationMs)}`;
    case "caption": {
      const at = statement.atCue ? ` at=${statement.atCue}` : "";
      return `Caption ${quoteTape(statement.text)} ${formatDuration(statement.durationMs)}${at}`;
    }
    case "mask":
      return `Mask ${quoteTape(statement.selector)}`;
    case "screenshot":
      return statement.path ? `Screenshot ${statement.path}` : "Screenshot";
    case "variant":
      return `Variant ${statement.dimensions.map((dim) => `${dim.name}=${dim.values.join(",")}`).join(" ")}`;
    case "upload":
      return `Upload ${quoteTape(statement.target)} ${statement.files.map((file) => quoteTape(file)).join(" ")}`;
    case "mock": {
      const body =
        statement.body?.kind === "inline"
          ? ` ${JSON.stringify(statement.body.json)}`
          : statement.body?.kind === "file"
            ? ` ${quoteTape(statement.body.file)}`
            : "";
      const delay = statement.delayMs !== undefined ? ` delay=${formatDuration(statement.delayMs)}` : "";
      return `Mock ${statement.method} ${JSON.stringify(statement.pattern)} ${statement.status}${body}${delay}`;
    }
    case "mockHar":
      return `MockHar ${quoteTape(statement.file)}`;
    case "titleCard":
    case "outroCard": {
      const name = statement.type === "titleCard" ? "TitleCard" : "OutroCard";
      const subtitle = statement.subtitle !== undefined ? ` ${quoteTape(statement.subtitle)}` : "";
      return `${name} ${quoteTape(statement.title)}${subtitle} ${formatDuration(statement.durationMs)}`;
    }
    case "chapter":
      return `Chapter ${quoteTape(statement.name)}`;
    case "cue":
      return `Cue ${quoteTape(statement.name)}`;
    case "audio": {
      const kind = statement.kind === "voice" ? " kind=voice" : "";
      const at = statement.atCue ? ` at=${statement.atCue}` : "";
      return `Audio ${quoteTape(statement.file)} volume=${statement.volume} fade=${formatDuration(statement.fadeMs)}${kind}${at}`;
    }
    case "compare":
      return `Compare ${quoteTape(statement.file)}`;
    default:
      return "";
  }
}

export function printTape(doc: Pick<TapeDocument, "statements">): string {
  return `${doc.statements.map((statement) => printStatement(statement)).join("\n")}\n`;
}

export function formatBytesLabel(bytes: number): string {
  return formatBytes(bytes);
}
