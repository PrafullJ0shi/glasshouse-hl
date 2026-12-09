// Glasshouse front end. Public Hyperliquid API only; nothing leaves the browser except those reads.
const API = "https://api.hyperliquid.xyz/info";
const WS = "wss://api.hyperliquid.xyz/ws";
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, text) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
const NS = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };

// ---------- formatting
export function usd(x) {
  if (x === null || x === undefined || !isFinite(x)) return "—";
  const a = Math.abs(x), s = x < 0 ? "−" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}k`;
  return `${s}$${a.toFixed(0)}`;
}
export function px(x) {
  if (x === null || x === undefined || !isFinite(x)) return "—";
  const a = Math.abs(x);
  const d = a >= 1000 ? 0 : a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 5 : 7;
  return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
const int = (n) => (n ?? 0).toLocaleString("en-US");
const pct = (x, d = 1) => (x === null || !isFinite(x) ? "—" : `${(x * 100).toFixed(d)}%`);
const localTime = (ms) => new Date(ms).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

// ---------- API
async function info(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`API ${r.status}`);
  return r.json();
}
let MARKS = {}, MARKS_AT = 0;
async function refreshMarks() {
  const [meta, ctxs] = await info({ type: "metaAndAssetCtxs" });
  const m = {};
  meta.universe.forEach((a, i) => { const p = parseFloat(ctxs[i]?.markPx); if (isFinite(p)) m[a.name] = p; });
  MARKS = m; MARKS_AT = Date.now();
  return m;
}
async function sha16(addr) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(addr.toLowerCase()));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// ---------- exposure score (documented in the page method note and docs/METHOD.md)
export function scoreParts({ notional, positions, fills }, studied) {
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const size = 30 * clamp(Math.log10(Math.max(notional, 1) / 1e3) / 5);
  let wsum = 0, w = 0;
  for (const p of positions) if (p.dist !== null) { wsum += p.notional * clamp(1 - Math.abs(p.dist) / 0.3); w += p.notional; }
  const liq = w ? 25 * (wsum / w) : 0;
  let habit = 0, topShare = null, hourShare = null, spanDays = 0;
  if (fills.length) {
    const byCoin = {}, byHour = new Array(24).fill(0);
    for (const f of fills) { byCoin[f.coin] = (byCoin[f.coin] || 0) + 1; byHour[new Date(f.time).getUTCHours()]++; }
    topShare = Math.max(...Object.values(byCoin)) / fills.length;
    hourShare = byHour.slice().sort((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0) / fills.length;
    spanDays = (Math.max(...fills.map((f) => f.time)) - Math.min(...fills.map((f) => f.time))) / 864e5;
    // an hour pattern only means something over several days, so it is scaled by span (full weight at 7 days)
    habit = (12.5 * topShare + 12.5 * clamp((hourShare - 0.25) / 0.75) * Math.min(1, spanDays / 7)) * Math.min(1, fills.length / 20);
  }
  const followed = studied && studied.copiers ? Math.min(20, 5 * studied.copiers) : 0;
  return { size, liq, habit, followed, total: Math.round(size + liq + habit + followed), topShare, hourShare, spanDays };
}
const band = (s) => (s >= 75 ? "very high" : s >= 50 ? "high" : s >= 25 ? "moderate" : "low");

// ---------- tool 01
let LEADERS = null;
async function leaders() { if (!LEADERS) LEADERS = await (await fetch("data/leaders.json")).json(); return LEADERS; }

async function readAddress(addr) {
  const status = $("#w-status");
  status.className = "status"; status.textContent = "Reading the public API…";
  $("#w-out").classList.add("hidden");
  stopWatch();
  try {
    const [state, fills, , L, h] = await Promise.all([
      info({ type: "clearinghouseState", user: addr }),
      info({ type: "userFills", user: addr, aggregateByTime: true }),
      Object.keys(MARKS).length ? Promise.resolve() : refreshMarks(),
      leaders(), sha16(addr),
    ]);
    renderWatched(addr, state, fills, L, h);
    status.textContent = `Read at ${localTime(Date.now())}. This is exactly what anyone else can read.`;
    $("#w-out").classList.remove("hidden");
  } catch (e) {
    status.className = "status err"; status.textContent = `Could not read that address (${e.message}). Check it and try again.`;
  }
}

let CURRENT = null;
function renderWatched(addr, state, fills, L, h) {
  const positions = (state.assetPositions || []).map((ap) => ap.position).filter((p) => parseFloat(p.szi) !== 0).map((p) => {
    const szi = parseFloat(p.szi), mark = MARKS[p.coin] ?? parseFloat(p.positionValue) / Math.abs(szi);
    const liq = p.liquidationPx ? parseFloat(p.liquidationPx) : null;
    return { coin: p.coin, szi, entry: parseFloat(p.entryPx), mark, notional: Math.abs(szi) * mark, lev: p.leverage?.value, levType: p.leverage?.type, liq, dist: liq ? (liq - mark) / mark : null };
  }).sort((a, b) => b.notional - a.notional);
  const notional = positions.reduce((a, p) => a + p.notional, 0);
  const studied = L.leaders[h] || null;
  const inCohort = L.cohort_with_entries.includes(h);
  const sp = scoreParts({ notional, positions, fills }, studied);
  CURRENT = { addr, positions, fills };

  $("#w-visible").textContent = usd(notional);
  $("#w-av").textContent = usd(parseFloat(state.marginSummary?.accountValue));
  $("#w-npos").textContent = int(positions.length);
  $("#w-nliq").textContent = int(positions.filter((p) => p.liq).length);

  $("#w-score").textContent = sp.total; $("#w-band").textContent = band(sp.total);
  $("#w-bar").style.width = `${sp.total}%`;
  const parts = $("#w-parts"); parts.replaceChildren();
  const part = (name, v, max, note) => { const d = el("div"); d.append(el("b", {}, `${name} ${v.toFixed(1)} / ${max}`), el("div", { class: "note" }, note)); parts.append(d); };
  part("Size visible", sp.size, 30, `${usd(notional)} of open positions`);
  part("Liquidation proximity", sp.liq, 25, positions.some((p) => p.liq) ? "notional-weighted distance to liquidation" : "no liquidation price shown");
  part("Habit", sp.habit, 25, fills.length ? `top coin ${pct(sp.topShare, 0)} of fills, top 6 hours ${pct(sp.hourShare, 0)}` : "no recent fills");
  part("Followed", sp.followed, 20, studied ? `${studied.copiers} copier wallet${studied.copiers > 1 ? "s" : ""} in the 30-day study` : inCohort ? "studied, no copier passed the rule" : "not in the studied cohort");

  const tb = $("#w-pos tbody"); tb.replaceChildren();
  const shown = positions.slice(0, 25);
  for (const p of shown) {
    const tr = el("tr");
    const near = p.dist !== null && Math.abs(p.dist) <= 0.1;
    [p.coin, p.szi > 0 ? "long" : "short", Math.abs(p.szi).toLocaleString("en-US", { maximumFractionDigits: 4 }), px(p.entry), px(p.mark), usd(p.notional),
     p.lev ? `${p.lev}× ${p.levType === "isolated" ? "iso" : "cross"}` : "—", px(p.liq), p.dist === null ? "—" : `${p.dist > 0 ? "+" : "−"}${Math.abs(p.dist * 100).toFixed(1)}%`]
      .forEach((v, i) => tr.append(el("td", i === 8 && near ? { class: "hot" } : {}, v)));
    tb.append(tr);
  }
  if (!positions.length) { const tr = el("tr"); tr.append(el("td", { colspan: 9 }, "No open perp positions right now.")); tb.append(tr); }
  if (positions.length > shown.length) { const tr = el("tr"); tr.append(el("td", { colspan: 9, class: "note" }, `Largest 25 of ${positions.length} positions shown; all ${positions.length} are public.`)); tb.append(tr); }

  // habits
  $("#w-fills").textContent = int(fills.length);
  if (fills.length) {
    const t0 = fills[fills.length - 1].time, t1 = fills[0].time;
    $("#w-span").textContent = `${localTime(t0)} to ${localTime(t1)}`;
    const byCoin = {}; fills.forEach((f) => (byCoin[f.coin] = (byCoin[f.coin] || 0) + 1));
    const [tc, tn] = Object.entries(byCoin).sort((a, b) => b[1] - a[1])[0];
    $("#w-topcoin").textContent = pct(sp.topShare, 0); $("#w-topcoin-n").textContent = `${tc}, ${int(tn)} fills`;
    $("#w-hours").textContent = pct(sp.hourShare, 0); $("#w-hours-n").textContent = sp.spanDays < 7 ? `of fills, but the fills span only ${sp.spanDays < 1 ? `${(sp.spanDays * 24).toFixed(1)} hours` : `${sp.spanDays.toFixed(1)} days`}, so this counts for less` : "of fills (25% if spread evenly)";
    const opens = fills.filter((f) => /^Open/.test(f.dir)).map((f) => parseFloat(f.px) * parseFloat(f.sz)).sort((a, b) => a - b);
    $("#w-medfill").textContent = opens.length ? usd(opens[Math.floor(opens.length / 2)]) : "—";
  } else { ["#w-span", "#w-topcoin-n", "#w-hours-n"].forEach((s) => ($(s).textContent = "")); $("#w-topcoin").textContent = $("#w-hours").textContent = $("#w-medfill").textContent = "—"; }
  hourChart(fills);

  const st = $("#w-study");
  st.textContent = studied
    ? `In the 30-day study (${L.window_utc} UTC), ${studied.copiers} wallet${studied.copiers > 1 ? "s" : ""} repeatedly opened the same coin and side within 60 seconds after this address, on ${int(studied.matched)} matched entries. Median pair reaction ${studied.median_pair_lag_s} s; fastest pair ${studied.fastest_pair_lag_s} s.`
    : inCohort
      ? `This address was one of the screened traders in the 30-day study (${L.window_utc} UTC). No wallet passed the copier rule against it in that window.`
      : `This address was not among the ${int(L.cohort_with_entries.length)} screened traders in the 30-day study, so there is no historical copier estimate. The live check below works for any address.`;
}

function hourChart(fills) {
  const s = $("#w-hourchart"); s.replaceChildren();
  const by = new Array(24).fill(0); fills.forEach((f) => by[new Date(f.time).getUTCHours()]++);
  const max = Math.max(1, ...by), W = 480, H = 150, bw = (W - 20) / 24, top6 = by.slice().sort((a, b) => b - a)[5] ?? 0;
  s.append(svgEl("line", { x1: 10, x2: W - 10, y1: H - 20, y2: H - 20, class: "ink" }));
  by.forEach((v, i) => {
    const h = (v / max) * (H - 40);
    const r = svgEl("rect", { x: 10 + i * bw + 1, y: H - 20 - h, width: bw - 2, height: h, fill: v >= top6 && v > 0 ? "var(--accent)" : "var(--rule)" });
    r.append(svgEl("title", {}, `${String(i).padStart(2, "0")}:00 UTC, ${v} fills`)); s.append(r);
    if (i % 6 === 0) s.append(svgEl("text", { x: 10 + i * bw, y: H - 5 }, `${String(i).padStart(2, "0")}h`));
  });
}

// live copy watch
let ws = null, watchTimer = null;
function stopWatch() { if (ws) { ws.close(); ws = null; } clearInterval(watchTimer); $("#watch-go").textContent = "Start watching"; }
function startWatch() {
  if (!CURRENT) return;
  if (ws) { stopWatch(); $("#watch-status").textContent = "Stopped."; return; }
  const addr = CURRENT.addr.toLowerCase(), N = parseInt($("#win").value, 10) * 1000;
  const coins = new Set(CURRENT.positions.map((p) => p.coin));
  const fc = {}; CURRENT.fills.forEach((f) => { if (!f.coin.startsWith("@") && !f.coin.includes("/")) fc[f.coin] = (fc[f.coin] || 0) + 1; });
  Object.entries(fc).sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([c]) => coins.add(c));
  [...coins].slice(25).forEach((c) => coins.delete(c));
  if (!coins.size) ["BTC", "ETH", "SOL", "HYPE"].forEach((c) => coins.add(c));
  const trades = {}, seenOids = new Set(), started = Date.now();
  const tb = $("#watch-table tbody");
  ws = new WebSocket(WS);
  ws.onopen = () => {
    for (const c of coins) ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "trades", coin: c } }));
    ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "userFills", user: addr } }));
    $("#watch-status").textContent = `Watching ${[...coins].join(", ")} and this address's fills. Leave the tab open.`;
    $("#watch-go").textContent = "Stop";
    watchTimer = setInterval(() => ws && ws.readyState === 1 && ws.send(JSON.stringify({ method: "ping" })), 30000);
  };
  ws.onclose = () => { if (ws) $("#watch-status").textContent = "Connection closed. Start again to keep watching."; ws = null; };
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.channel === "trades") {
      for (const t of d.data) { (trades[t.coin] ||= []).push(t); }
      const cut = Date.now() - 180000; for (const c in trades) trades[c] = trades[c].filter((t) => t.time >= cut);
    } else if (d.channel === "userFills" && !d.data.isSnapshot) {
      for (const f of d.data.fills) {
        if (!/^Open/.test(f.dir) || seenOids.has(f.oid)) continue;
        seenOids.add(f.oid);
        const idx = f.side === "B" ? 0 : 1, t0 = f.time, coin = f.coin;
        const baseline = coins.has(coin) && t0 - N >= started;
        if (!coins.has(coin)) { coins.add(coin); ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "trades", coin } })); }
        $("#watch-tablewrap").classList.remove("hidden");
        const tr = el("tr"); tr.append(el("td", {}, new Date(t0).toLocaleTimeString()), el("td", {}, coin), el("td", {}, f.dir.replace("Open ", "").toLowerCase()), el("td", {}, usd(parseFloat(f.px) * parseFloat(f.sz))), el("td", {}, "counting…"), el("td", {}, "…"));
        tb.prepend(tr);
        setTimeout(() => {
          const ts = trades[coin] || [];
          const who = (lo, hi) => new Set(ts.filter((t) => t.time > lo && t.time <= hi).map((t) => t.users?.[idx]?.toLowerCase()).filter((u) => u && u !== addr)).size;
          const after = who(t0, t0 + N), before = baseline ? who(t0 - N - 1, t0 - 1) : null;
          tr.children[4].textContent = int(after); tr.children[5].textContent = before === null ? "no baseline yet" : int(before);
          if (before !== null && after > before) tr.className = "hl";
        }, N + 2500);
      }
    }
  };
}

// ---------- tools 02 and 03
let EXPO = null;
function remark() {
  const t = { notional: 0, w5: 0, w10: 0 }, rows = [];
  for (const [coin, c] of Object.entries(EXPO.coins)) {
    const mark = MARKS[coin] ?? c.mark; if (!mark) continue;
    let L = 0, S = 0, w5 = 0;
    for (const [szi, liq] of c.pos) {
      const n = Math.abs(szi) * mark; if (szi > 0) L += n; else S += n;
      if (liq) { const d = Math.abs(liq - mark) / mark; if (d <= 0.05) { t.w5++; w5++; } if (d <= 0.1) t.w10++; }
    }
    t.notional += L + S; rows.push({ coin, mark, L, S, n: c.pos.length, w5 });
  }
  rows.sort((a, b) => b.L + b.S - (a.L + a.S));
  return { t, rows };
}
function renderTicker() {
  const { t, rows } = remark();
  $("#t-notional").textContent = usd(t.notional); $("#h-notional").textContent = usd(t.notional);
  $("#t-w5").textContent = int(t.w5); $("#t-w10").textContent = int(t.w10);
  $("#t-updated").textContent = MARKS_AT ? `marks ${new Date(MARKS_AT).toLocaleTimeString()}, positions as of ${localTime(EXPO.generated_unix * 1000)}` : "snapshot marks";
  const tb = $("#t-coins tbody"); tb.replaceChildren();
  rows.slice(0, 12).forEach((r) => { const tr = el("tr"); [r.coin, px(r.mark), usd(r.L), usd(r.S), int(r.n), int(r.w5)].forEach((v, i) => tr.append(el("td", i === 5 && r.w5 ? { class: "hot" } : {}, v))); tb.append(tr); });
  const dot = $("#t-dot"); dot.classList.add("dim"); setTimeout(() => dot.classList.remove("dim"), 300);
  renderMap();
}
function spark(hist) {
  const s = $("#t-spark"); s.replaceChildren();
  if (hist.length < 2) { s.setAttribute("viewBox", "0 0 960 40"); s.append(svgEl("text", { x: 0, y: 24 }, `One snapshot so far (${localTime(hist[0]?.[0] * 1000)}). The line fills in as the scheduled job adds snapshots.`)); return; }
  const W = 960, H = 120, xs = hist.map((h) => h[0]), ys = hist.map((h) => h[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys), pad = Math.max((hi - lo) * 0.15, hi * 0.002);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = lo - pad, y1 = hi + pad;
  const X = (x) => 110 + ((x - x0) / (x1 - x0 || 1)) * (W - 120), Y = (y) => H - 20 - ((y - y0) / (y1 - y0 || 1)) * (H - 30);
  s.append(svgEl("line", { x1: 110, x2: W - 10, y1: H - 20, y2: H - 20, class: "rule" }));
  s.append(svgEl("polyline", { points: hist.map((h) => `${X(h[0])},${Y(h[1])}`).join(" "), class: "accs", "stroke-width": 1.5 }));
  s.append(svgEl("text", { x: 0, y: Y(hi) + 4 }, `high ${usd(hi)}`), svgEl("text", { x: 0, y: Y(lo) + 12 }, `low ${usd(lo)}`));
  s.append(svgEl("text", { x: 110, y: H - 4 }, localTime(x0 * 1000)), svgEl("text", { x: W - 10, y: H - 4, "text-anchor": "end" }, localTime(x1 * 1000)));
}

const STEP = 0.025, SPAN = 0.5, NB = 40, LEVELS = [[1, 0.14], [1e5, 0.3], [1e6, 0.5], [1e7, 0.75], [5e7, 1]];
const level = (v) => { let o = 0; for (const [th, op] of LEVELS) if (v >= th) o = op; return o; };
export function bins(pos, mark) {
  const b = new Array(NB).fill(0), n = new Array(NB).fill(0);
  for (const [szi, liq] of pos) {
    if (!liq) continue; const d = (liq - mark) / mark; if (Math.abs(d) >= SPAN) continue;
    const i = Math.min(NB - 1, Math.floor((d + SPAN) / STEP + 1e-9)); b[i] += Math.abs(szi) * mark; n[i]++;
  }
  return { b, n };
}
function renderMap() {
  const s = $("#m-heat"); s.replaceChildren();
  const rows = Object.entries(EXPO.coins).map(([coin, c]) => { const mark = MARKS[coin] ?? c.mark; const { b, n } = bins(c.pos, mark); return { coin, mark, b, n, tot: b.reduce((a, x) => a + x, 0) }; })
    .filter((r) => r.tot > 0).sort((a, b) => b.tot - a.tot).slice(0, 18);
  const LW = 64, CW = 22, CH = 22, W = LW + NB * CW + 70, H = rows.length * CH + 40;
  s.setAttribute("viewBox", `0 0 ${W} ${H}`); s.setAttribute("width", W); s.style.minWidth = `${Math.min(W, 720)}px`;
  rows.forEach((r, j) => {
    const y = 8 + j * CH;
    s.append(svgEl("text", { x: 0, y: y + 15, style: "fill:var(--ink)" }, r.coin));
    r.b.forEach((v, i) => {
      const x = LW + i * CW;
      s.append(svgEl("rect", { x, y, width: CW - 1, height: CH - 1, fill: "none", class: "rule", "stroke-width": 0.5 }));
      if (v > 0) {
        const lo = -SPAN + i * STEP, cell = svgEl("rect", { x, y, width: CW - 1, height: CH - 1, class: "acc", "fill-opacity": level(v) });
        cell.append(svgEl("title", {}, `${r.coin}: ${usd(v)} in ${r.n[i]} position${r.n[i] > 1 ? "s" : ""} liquidating ${(lo * 100).toFixed(1)}% to ${((lo + STEP) * 100).toFixed(1)}% from the mark (${px(r.mark * (1 + lo))} to ${px(r.mark * (1 + lo + STEP))})`));
        s.append(cell);
      }
    });
    s.append(svgEl("text", { x: LW + NB * CW + 6, y: y + 15 }, usd(r.tot)));
  });
  const xm = LW + (NB / 2) * CW - 0.5, yb = 8 + rows.length * CH;
  s.append(svgEl("line", { x1: xm, x2: xm, y1: 2, y2: yb + 4, class: "ink", "stroke-width": 1.5 }));
  [-0.5, -0.25, 0, 0.25, 0.5].forEach((d) => s.append(svgEl("text", { x: LW + ((d + SPAN) / STEP) * CW, y: yb + 18, "text-anchor": d === -0.5 ? "start" : d === 0.5 ? "end" : "middle" }, d === 0 ? "mark" : `${d > 0 ? "+" : "−"}${Math.abs(d * 100)}%`)));
  s.append(svgEl("text", { x: LW, y: yb + 32 }, "← longs liquidate below the mark"), svgEl("text", { x: LW + NB * CW, y: yb + 32, "text-anchor": "end" }, "shorts liquidate above →"));
  // nearest clusters
  const near = [];
  for (const r of rows.concat(Object.entries(EXPO.coins).filter(([c]) => !rows.find((x) => x.coin === c)).map(([coin, c]) => { const mark = MARKS[coin] ?? c.mark; return { coin, mark, ...bins(c.pos, mark) }; }))) {
    let best = -1;
    for (let i = 14; i <= 25; i++) if (r.b[i] >= 250000 && (best < 0 || r.b[i] > r.b[best])) best = i;
    if (best >= 0) { const lo = -SPAN + best * STEP; near.push({ coin: r.coin, side: lo < 0 ? "longs" : "shorts", lo, v: r.b[best], n: r.n[best], mark: r.mark }); }
  }
  near.sort((a, b) => Math.abs(a.lo + STEP / 2) - Math.abs(b.lo + STEP / 2));
  const tb = $("#m-near tbody"); tb.replaceChildren();
  near.slice(0, 12).forEach((r) => { const tr = el("tr"); [r.coin, r.side, `${px(r.mark * (1 + r.lo))} – ${px(r.mark * (1 + r.lo + STEP))}`, `${r.lo < 0 ? "−" : "+"}${(Math.min(Math.abs(r.lo), Math.abs(r.lo + STEP)) * 100).toFixed(1)}% to ${(Math.max(Math.abs(r.lo), Math.abs(r.lo + STEP)) * 100).toFixed(1)}%`, usd(r.v), int(r.n)].forEach((v) => tr.append(el("td", {}, v))); tb.append(tr); });
  if (!near.length) { const tr = el("tr"); tr.append(el("td", { colspan: 6 }, "No band within 15% of the mark holds $250k or more right now.")); tb.append(tr); }
}
function legend() {
  const g = $("#m-legend"); g.replaceChildren();
  [["under $100k", 0.14], ["$100k–1M", 0.3], ["$1M–10M", 0.5], ["$10M–50M", 0.75], ["over $50M", 1]].forEach(([t, o]) => { const s = el("span"); const i = el("i"); i.style.opacity = o; s.append(i, document.createTextNode(t)); g.append(s); });
}

// ---------- tool 04
let BOARD = null;
function renderBoard() {
  const by = $("#sort").value, n = parseInt($("#rows").value, 10);
  const rows = BOARD.board.slice().sort(by === "fast" ? (a, b) => a.median_s - b.median_s || b.matched - a.matched : by === "matched" ? (a, b) => b.matched - a.matched : (a, b) => b.pairs - a.pairs || b.matched - a.matched);
  const tb = $("#c-board tbody"); tb.replaceChildren();
  rows.slice(0, n).forEach((r, i) => { const tr = el("tr"); [i + 1, `#${r.id}`, `${r.median_s.toFixed(2)} s`, `${r.p25_s.toFixed(1)}–${r.p75_s.toFixed(1)} s`, pct(r.within_1s, 0), int(r.matched), int(r.pairs), int(r.before)].forEach((v, k) => tr.append(el("td", k === 2 && r.median_s < 1 ? { class: "hot" } : {}, String(v)))); tb.append(tr); });
}
function histogram(t) {
  const s = $("#c-hist"); s.replaceChildren();
  const e = t.lag_hist_edges_s, v = t.lag_hist_pairs, W = 480, H = 170, bw = (W - 20) / v.length, max = Math.max(...v);
  s.append(svgEl("line", { x1: 10, x2: W - 10, y1: H - 24, y2: H - 24, class: "ink" }));
  v.forEach((c, i) => {
    const h = (c / max) * (H - 50), x = 10 + i * bw;
    const r = svgEl("rect", { x: x + 2, y: H - 24 - h, width: bw - 4, height: h, class: "acc", "fill-opacity": e[i + 1] <= 10 ? 1 : 0.4 });
    r.append(svgEl("title", {}, `${c} pairs with median reaction ${e[i]}–${e[i + 1]} s`)); s.append(r);
    s.append(svgEl("text", { x: x + bw / 2, y: H - 28 - h, "text-anchor": "middle", style: "fill:var(--ink)" }, c));
    s.append(svgEl("text", { x: x + bw / 2, y: H - 8, "text-anchor": "middle" }, `${e[i]}–${e[i + 1]}s`));
  });
}

// ---------- boot
async function boot() {
  legend();
  const [expo, hist, cop] = await Promise.all(["exposure", "history", "copiers"].map((f) => fetch(`data/${f}.json`).then((r) => r.json())));
  EXPO = expo; BOARD = cop;
  document.querySelectorAll('[data-k="snap"]').forEach((e) => (e.textContent = localTime(expo.generated_unix * 1000)));
  const k = (key, v) => document.querySelectorAll(`[data-k="${key}"]`).forEach((e) => (e.textContent = v));
  k("cohort-rule", expo.cohort.rule); k("cohort-read", `This snapshot read ${int(expo.cohort.read)} of ${int(expo.cohort.size)} accounts at ${localTime(expo.generated_unix * 1000)}.`);
  k("ver", `positions snapshot ${expo.generated_utc}`);
  k("placebo", int(cop.totals.placebo_pairs)); k("c-source", cop.source); k("c-window", cop.window_utc); k("c-cohort", int(cop.cohort.wallets)); k("c-active", int(cop.cohort.with_entries));
  k("c-rule", cop.rule); k("c-min", cop.totals.board_min_matched); k("c-elig", int(cop.totals.board_eligible));
  $("#t-liq").textContent = int(expo.totals.liq_prices_visible); $("#t-pos").textContent = `across ${int(expo.totals.positions)} open positions`;
  $("#t-acc").textContent = int(expo.totals.accounts_with_positions); $("#t-cohort").textContent = `of ${int(expo.cohort.read)} accounts read`;
  $("#t-lev").textContent = expo.totals.median_leverage ? `${expo.totals.median_leverage}×` : "—";
  spark(hist);
  $("#c-pairs").textContent = int(cop.totals.pairs); $("#c-pairs-n").textContent = `${int(cop.totals.followers)} copier wallets on ${int(cop.totals.leaders)} traders`;
  $("#c-med").textContent = `${cop.totals.pair_median_lag_s["50"]} s`; $("#c-med-n").textContent = `middle half ${cop.totals.pair_median_lag_s["25"]}–${cop.totals.pair_median_lag_s["75"]} s`;
  $("#c-placebo").textContent = int(cop.totals.placebo_pairs);
  $("#h-liq").textContent = int(expo.totals.liq_prices_visible); $("#h-lag").textContent = `${cop.totals.pair_median_lag_s["50"]} s`; $("#h-pairs").textContent = int(cop.totals.pairs); $("#h-pairs-n").textContent = `on ${int(cop.totals.leaders)} screened traders · tool 04`;
  histogram(cop.totals); renderBoard();
  $("#sort").onchange = renderBoard; $("#rows").onchange = renderBoard;
  renderTicker();
  const tick = async () => { try { await refreshMarks(); renderTicker(); } catch (e) { $("#t-updated").textContent = `live marks unavailable (${e.message}); showing snapshot marks`; } };
  tick(); setInterval(() => { if (!document.hidden) tick(); }, 15000);
}

const VALID = /^0x[0-9a-fA-F]{40}$/;
$("#addr-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const a = $("#addr").value.trim();
  if (!VALID.test(a)) { const s = $("#w-status"); s.className = "status err"; s.textContent = "That is not a 0x address with 40 hex characters."; return; }
  history.replaceState(null, "", `?a=${a.toLowerCase()}#watched`); readAddress(a.toLowerCase());
});
document.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => { $("#addr").value = b.dataset.ex; $("#addr-form").requestSubmit(); }));
$("#watch-form").addEventListener("submit", (e) => { e.preventDefault(); startWatch(); });
boot().catch((e) => console.error(e));
const qa = new URLSearchParams(location.search).get("a");
if (qa && VALID.test(qa)) { $("#addr").value = qa; readAddress(qa.toLowerCase()); }
