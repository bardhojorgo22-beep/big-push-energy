// Which number of writing threads is best here? node scripts/threads.mjs 4 6 8
import { ask, stopModel } from "../src/model.js"; import { messages, SCHEMA } from "../src/pitch.js"; import { readMachine } from "../src/meter.js";
const brief = "Repo: acme/shop\nCommit title: Retry failed payments\nWhat changed:\n- Adds function retryCharge() in pay.js\n- Raises the payment timeout from 5 to 20 seconds (pay.js)\nRisks found: none\nLines from the diff:\n- await charge(card)\n+ await retryCharge(card, 3)";
for (const n of process.argv.slice(2)) { process.env.BPE_THREADS = n; const c = readMachine().cpu, t = Date.now(); console.log(`== ${n} threads`); try { await ask(messages(brief), SCHEMA, { temperature: 0, slot: 0, timeoutMs: 60000 }); } catch (e) { console.log(`failed: ${e.message}`); } console.log(`${((Date.now() - t) / 1000).toFixed(1)} s, ${Math.round(readMachine().cpu - c)} CPU seconds`); stopModel(); await new Promise((r) => setTimeout(r, 1500)); }
process.exit(0);
