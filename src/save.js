// Small files that have to survive a full disk or a kill: written next to the old one, then swapped in one go.
import { renameSync, writeFileSync } from "node:fs";

export function save(file, data) { writeFileSync(`${file}.new`, JSON.stringify(data)); renameSync(`${file}.new`, file); }
