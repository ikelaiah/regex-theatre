import type { Result } from "./engine";

export type Cell = string | null;
export type Grid = { columns: string[]; rows: Cell[][] };
export const maxFiles = 10,
  maxBytes = 10_000_000,
  totalBytes = 25_000_000;
export function validateFiles(files: { size: number }[]) {
  if (!files.length || files.length > maxFiles)
    throw Error("Choose between 1 and 10 files.");
  if (files.some((f) => f.size > maxBytes))
    throw Error("Each file must be 10 MB or smaller.");
  if (files.reduce((n, f) => n + f.size, 0) > totalBytes)
    throw Error("Choose at most 25 MB in total.");
}
export function spreadsheet(value: Cell) {
  const text = value ?? "";
  const prefix = /^(?:\s*[=+@\-＝＋－＠]|[\t\r\n])/.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}
export function serialize({ columns, rows }: Grid, format: string) {
  if (format === "JSON")
    return JSON.stringify(
      rows.map((row) =>
        Object.fromEntries(columns.map((key, i) => [key, row[i]])),
      ),
      null,
      2,
    );
  return [columns, ...rows]
    .map((row) => row.map(spreadsheet).join(format === "CSV" ? "," : "\t"))
    .join("\r\n");
}
export function captureTable(result: Result, text: string) {
  const columns = [
    "#",
    "Start",
    "End",
    "Match",
    ...result.names.map((n, i) => "$" + (i + 1) + (n ? " · " + n : "")),
  ];
  const rows: Cell[][] = [];
  let bytes = 0;
  for (const [i, hit] of result.hits.entries()) {
    const [start, end] = hit.ranges[0]!;
    const row = [
      String(i + 1),
      String(start),
      String(end),
      ...hit.ranges.map((range) => (range ? text.slice(...range) : null)),
    ];
    bytes += row.reduce((n, x) => n + (x?.length ?? 0), 0);
    if (bytes > 4_000_000) break;
    rows.push(row);
  }
  return {
    columns,
    rows,
    limited: result.limited || rows.length < result.hits.length,
  };
}

export type FileResult = {
  name: string;
  matches: number;
  lines: number;
  limited: boolean;
  clipped: boolean;
  rows: string[][];
};
export function scanFile(
  name: string,
  text: string,
  pattern: string,
  flags: string,
  byLine: boolean,
): FileResult {
  if (!pattern) throw Error("Enter an expression first.");
  if (text.includes("\0"))
    throw Error("Binary or UTF-16 data detected. Choose UTF-8 text.");
  const re = new RegExp(pattern, flags.replace("d", ""));
  const result: FileResult = {
    name,
    matches: 0,
    lines: 0,
    limited: false,
    clipped: false,
    rows: [],
  };
  let yes = 0,
    no = 0,
    units = 0,
    lastLine = 0;
  let lineStart = 0;
  function save(
    line: number,
    matched: boolean,
    value: string,
    index: number,
    offset: number,
  ) {
    if ((matched ? yes++ : no++) >= 1000 || units > 500000) {
      result.clipped = true;
      return;
    }
    const from = byLine ? offset : lineStart;
    const through = boundary?.index ?? text.length;
    const context = matched
      ? text.slice(from, Math.min(through, from + 300)) +
        (through - from > 300 ? "…" : "")
      : "";
    units += value.length + context.length;
    if (units > 500000) {
      result.clipped = true;
      return;
    }
    result.rows.push([
      name,
      String(line),
      matched ? "Match" : "No match",
      String(index),
      value,
      context,
    ]);
  }
  const breaks = /\r\n?|\n/g;
  let boundary = breaks.exec(text),
    line = 1;
  function scan(input: string, offset: number) {
    re.lastIndex = 0;
    let found = false;
    for (const hit of re.global ? input.matchAll(re) : [re.exec(input)]) {
      if (!hit) break;
      if (result.matches >= 50000) {
        result.limited = true;
        return;
      }
      if (!byLine)
        while (boundary && breaks.lastIndex <= hit.index) {
          lineStart = breaks.lastIndex;
          line++;
          boundary = breaks.exec(text);
        }
      found = true;
      result.matches++;
      if (lastLine !== line) {
        lastLine = line;
        result.lines++;
      }
      save(line, true, hit[0], offset + hit.index, offset);
    }
    if (!found) save(line, false, input, offset, offset);
  }
  if (!byLine) scan(text, 0);
  else {
    let pos = 0;
    while (true) {
      if (line > 200000) {
        result.limited = true;
        break;
      }
      scan(text.slice(pos, boundary?.index), pos);
      if (!boundary || result.limited) break;
      pos = breaks.lastIndex;
      if (pos === text.length) break;
      line++;
      boundary = breaks.exec(text);
    }
  }
  return result;
}
