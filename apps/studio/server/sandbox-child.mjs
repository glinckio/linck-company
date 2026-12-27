// Runs ONE example inside `node --permission` (no files, no processes, no environment), in a
// fresh context without any object of the host: only plain JavaScript, console.log and timers.
import vm from 'node:vm';

let code = '';
for await (const chunk of process.stdin) code += chunk;

// The console and the timers are written in the context's own JavaScript, so the example never
// touches a function that belongs to this process. Timers run on a virtual clock, at once.
const PRELUDE = `
(() => {
  const out = [];
  let size = 0, clock = 0, seq = 0;
  const queue = [];
  const show = (v, depth, seen) => {
    if (typeof v === 'string') return depth === 0 ? v : "'" + v + "'";
    if (typeof v === 'bigint') return String(v) + 'n';
    if (typeof v === 'function') return '[Function' + (v.name ? ': ' + v.name : ' (anonymous)') + ']';
    if (typeof v === 'symbol') return v.toString();
    if (Object.is(v, -0)) return '-0';
    if (typeof v !== 'object' || v === null) return String(v);
    if (seen.includes(v)) return '[Circular *1]';
    const next = [...seen, v];
    const sub = (x) => show(x, depth + 1, next);
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (v instanceof Date) return v.toISOString();
    if (v instanceof RegExp) return String(v);
    if (v instanceof Promise) return 'Promise {}';
    if (depth > 3) return Array.isArray(v) ? '[Array]' : '[Object]';
    if (Array.isArray(v)) {
      const items = [];
      for (let i = 0; i < v.length; i++) items.push(i in v ? sub(v[i]) : '<1 empty item>');
      return items.length ? '[ ' + items.join(', ') + ' ]' : '[]';
    }
    if (v instanceof Map) return 'Map(' + v.size + ') { ' + [...v].map(([k, x]) => sub(k) + ' => ' + sub(x)).join(', ') + ' }';
    if (v instanceof Set) return 'Set(' + v.size + ') { ' + [...v].map(sub).join(', ') + ' }';
    const name = v.constructor && v.constructor !== Object ? v.constructor.name + ' ' : '';
    const props = Object.entries(v).map(([k, x]) => (/^[A-Za-z_$][\\w$]*$/.test(k) ? k : "'" + k + "'") + ': ' + sub(x));
    return props.length ? name + '{ ' + props.join(', ') + ' }' : name + '{}';
  };
  const log = (...args) => {
    const line = args.map((a) => show(a, 0, [])).join(' ');
    size += line.length + 1;
    if (size > 4000) throw new Error('saída grande demais');
    out.push(line);
  };
  const console = Object.freeze({ log, info: log, warn: log, error: log });
  const add = (fn, ms, args, every) => {
    if (typeof fn !== 'function') throw new TypeError('callback inválido');
    const id = ++seq;
    const wait = Math.max(1, Number(ms) || 0);
    queue.push({ id, at: clock + wait, fn, args, every: every ? wait : 0 });
    return id;
  };
  const drop = (id) => {
    const i = queue.findIndex((t) => t.id === id);
    if (i >= 0) queue.splice(i, 1);
  };
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  define('console', console);
  define('setTimeout', (fn, ms, ...args) => add(fn, ms, args, false));
  define('setInterval', (fn, ms, ...args) => add(fn, ms, args, true));
  define('clearTimeout', drop);
  define('clearInterval', drop);
  define('queueMicrotask', (fn) => void Promise.resolve().then(fn));
  const tick = () => {
    if (queue.length === 0) return false;
    queue.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = queue.shift();
    clock = t.at;
    if (t.every) queue.push({ ...t, at: clock + t.every });
    t.fn(...t.args);
    return true;
  };
  return { tick, text: () => out.join('\\n') };
})()`;

const TIME = { timeout: 2000 };
const context = vm.createContext(Object.create(null), {
  codeGeneration: { strings: false, wasm: false },
  microtaskMode: 'afterEvaluate',
});
let error = null;
// The handle stays in a context variable the example cannot name.
const key = `__h${Math.random().toString(36).slice(2)}`;
vm.runInContext(
  `Object.defineProperty(globalThis, '${key}', { value: ${PRELUDE}, enumerable: false });`,
  context,
);
const call = (expr) => vm.runInContext(expr, context, TIME);
try {
  vm.runInContext(code, context, { ...TIME, filename: 'exemplo.js' });
  for (let i = 0; i < 500 && call(`${key}.tick()`) === true; i++);
} catch (e) {
  let message = 'erro';
  try {
    message = `${String(e?.name ?? 'Error')}: ${String(e?.message ?? '')}`.slice(0, 300);
  } catch {
    // An example may throw something that cannot be read.
  }
  error = message;
}
const output = call(`${key}.text()`);
process.stdout.write(JSON.stringify({ output: typeof output === 'string' ? output : '', error }));
