"use strict";
const CF = "https://speed.cloudflare.com";
const DL_BYTES = 25e6, DL_MAX_MS = 8000, UL_BYTES = 4e6, TIMEOUT = 15000;
const $ = (id) => document.getElementById(id);

function parse(line) {
  const s = line.trim().replace(/^socks5h?:\/\//i, "");
  if (!s) return null;
  let [host, port, user, ...rest] = s.split(":");
  let pass = rest.join(":");
  // forme URL : utilisateur:motdepasse@hôte:port
  const m = port && port.includes("@") && /^([^:]*):(.*)@([^:@]+):(\d+)\/?$/.exec(s);
  if (m) [user, pass, host, port] = [decode(m[1]), decode(m[2]), m[3], m[4]];
  const p = parseInt(port, 10);
  if (!host || !(p > 0 && p < 65536)) return { raw: s, bad: true };
  return { raw: s, host, port: p, user: user || "", pass };
}

// Dans une URL, « @ » et « : » du mot de passe sont encodés (%40, %3A).
function decode(v) {
  try { return decodeURIComponent(v); } catch { return v; }
}

async function req(url, tag, opts = {}, timeout = TIMEOUT) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const u = url + (url.includes("?") ? "&" : "?") + "__spt=" + tag + "&r=" + Math.random().toString(36).slice(2);
    const r = await fetch(u, { cache: "no-store", credentials: "omit", signal: ctl.signal, ...opts });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return { r, ctl, t };
  } catch (e) { clearTimeout(t); throw e; }
}

async function trace(tag) {
  const { r, t } = await req(CF + "/cdn-cgi/trace", tag || "none");
  const txt = await r.text(); clearTimeout(t);
  return Object.fromEntries(txt.trim().split("\n").map((l) => l.split("=")));
}

async function ping(tag) {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const { r, t } = await req(CF + "/__down?bytes=0", tag);
    await r.arrayBuffer(); clearTimeout(t);
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

async function download(tag) {
  const t0 = performance.now();
  const { r, ctl, t } = await req(CF + "/__down?bytes=" + DL_BYTES, tag, {}, DL_MAX_MS + 5000);
  const reader = r.body.getReader();
  let bytes = 0, tFirst = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!tFirst) tFirst = performance.now();
      bytes += value.length;
      if (performance.now() - t0 > DL_MAX_MS) { ctl.abort(); break; }
    }
  } catch (e) { if (!bytes) throw e; }
  clearTimeout(t);
  const secs = (performance.now() - (tFirst || t0)) / 1000;
  return (bytes * 8) / secs / 1e6;
}

async function upload(tag) {
  const body = new Uint8Array(UL_BYTES);
  const t0 = performance.now();
  const { r, t } = await req(CF + "/__up", tag, { method: "POST", body }, 30000);
  await r.arrayBuffer(); clearTimeout(t);
  return (UL_BYTES * 8) / ((performance.now() - t0) / 1000) / 1e6;
}

const fmtMs = (v) => Math.round(v) + " ms";
const fmtMb = (v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + " Mb/s";
function errMsg(e) {
  if (e.name === "AbortError") return "délai dépassé";
  if (/NetworkError/i.test(e.message)) return "refusé (auth invalide ou proxy hors ligne)";
  return e.message;
}

function row(p) {
  const tr = document.createElement("tr");
  tr.innerHTML = "<td></td><td class='run'>…</td><td></td><td></td><td></td><td></td><td></td>";
  tr.cells[0].textContent = p.host ? `${p.host}:${p.port}${p.user ? " (" + p.user + ")" : ""}` : p.raw;
  tr.cells[0].title = tr.cells[0].textContent;
  $("out").appendChild(tr);
  return (i, text, cls) => { tr.cells[i].textContent = text; if (cls) tr.cells[i].className = cls; };
}

let directIp = null;

async function testOne(p, set, quick) {
  if (p.bad) return set(1, "format invalide", "ko");
  const tag = Math.random().toString(36).slice(2, 10);
  await browser.runtime.sendMessage({ type: "set", id: tag, proxy: p });
  let step = 1;
  try {
    set(1, "connexion…", "run");
    const tr = await trace(tag);
    if (directIp && tr.ip === directIp) throw new Error("proxy injoignable (bascule en direct)");
    set(1, "OK", "ok"); set(2, tr.ip || "?"); set(3, tr.loc || "?");
    step = 4; set(4, fmtMs(await ping(tag)));
    if (quick) return;
    step = 5; set(5, "…"); set(5, fmtMb(await download(tag)));
    step = 6; set(6, "…"); set(6, fmtMb(await upload(tag)));
  } catch (e) {
    if (step === 1) { set(1, "KO", "ko"); set(2, errMsg(e), "err"); }
    else set(step, errMsg(e), "err");
  } finally {
    browser.runtime.sendMessage({ type: "del", id: tag });
  }
}

async function run() {
  const lines = $("list").value.split(/\r?\n/).map(parse).filter(Boolean);
  browser.storage.local.set({ list: $("list").value });
  if (!lines.length) return;
  $("out").innerHTML = ""; $("run").disabled = true;
  const quick = $("quick").checked;
  $("status").textContent = "IP directe…";
  try { directIp = (await trace(null)).ip; } catch (e) { directIp = null; }
  for (let i = 0; i < lines.length; i++) {
    $("status").textContent = `${i + 1} / ${lines.length}`;
    const set = row(lines[i]);
    await testOne(lines[i], set, quick);
  }
  const ok = [...$("out").querySelectorAll("td.ok")].length;
  $("status").textContent = `Terminé : ${ok} / ${lines.length} fonctionnel(s)`;
  $("run").disabled = false;
}

$("run").addEventListener("click", run);
browser.storage.local.get("list").then((s) => { if (s.list) $("list").value = s.list; });
