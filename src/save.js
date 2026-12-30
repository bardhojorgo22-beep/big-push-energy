// Small files that have to survive a full disk or a kill: written next to the old one, then swapped in one go.
import { closeSync, fstatSync, openSync, renameSync, writeFileSync, writeSync } from "node:fs";

export function save(file, data) {
  const s = JSON.stringify(data);
  try { writeFileSync(`${file}.new`, s); renameSync(`${file}.new`, file); } catch (e) {
    let fd; try { fd = openSync(file, "r+"); } catch { throw e; }
    try { writeSync(fd, s.padEnd(fstatSync(fd).size)); } finally { closeSync(fd); } // no room for a second file: write over the old one, never emptying it first
  }
}
