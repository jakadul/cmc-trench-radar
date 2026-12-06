/**
 * Zero-dependency web UI: Node http + one HTML page.
 * Endpoints: GET /api/screen, GET /api/radar, GET /api/global, GET / (UI).
 */
import { createServer } from "node:http";
import { cmcClient } from "./cmc.js";
import { screen, fetchListings, PRESETS } from "./screener.js";
import { radar } from "./radar.js";

const PORT = Number(process.env.PORT || 8787);

const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CMC Trench Radar</title>
<style>
 :root{color-scheme:dark}
 body{background:#0b0e11;color:#e6e9ef;font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;margin:0;padding:24px}
 h1{font-size:20px;margin:0 0 4px} h1 span{color:#f7931a}
 .sub{color:#8b93a1;margin-bottom:20px}
 .row{display:flex;gap:16px;flex-wrap:wrap}
 .card{background:#141922;border:1px solid #232a36;border-radius:10px;padding:14px 16px;min-width:260px;flex:1}
 .card h2{font-size:13px;color:#8b93a1;text-transform:uppercase;letter-spacing:.06em;margin:0 0 8px}
 .big{font-size:26px} .up{color:#2ecc71} .down{color:#e74c3c}
 table{width:100%;border-collapse:collapse;font-size:13px}
 td,th{text-align:right;padding:5px 8px;border-bottom:1px solid #1c2330}
 td:first-child,th:first-child{text-align:left}
 .tabs{margin:16px 0 10px;display:flex;gap:8px;flex-wrap:wrap}
 button{background:#1c2330;color:#e6e9ef;border:1px solid #2a3342;border-radius:6px;padding:7px 12px;cursor:pointer;font:inherit}
 button.active{background:#f7931a;color:#0b0e11;border-color:#f7931a}
 .err{color:#e74c3c;padding:16px}
</style></head><body>
<h1>CMC <span>Trench Radar</span></h1>
<div class="sub">Screener + listing radar on the CoinMarketCap API — Build with CMC Hackathon Round 2</div>
<div class="row">
  <div class="card"><h2>BTC dominance</h2><div class="big" id="dom">…</div>
    <div id="cap" class="sub"></div></div>
  <div class="card"><h2>Market cap (24h)</h2><div class="big" id="mcap">…</div>
    <div id="vol" class="sub"></div></div>
  <div class="card"><h2>New listings (30d window)</h2><div class="big" id="new">…</div>
    <div id="chains" class="sub"></div></div>
  <div class="card"><h2>Newest on CMC</h2><div id="recent" class="sub" style="font-size:13px">…</div></div>
</div>
<div class="tabs" id="tabs"></div>
<div class="card" id="table">loading…</div>
<script>
const PRESETS=${JSON.stringify(Object.keys(PRESETS))};
const money=n=>n==null?"-":n>=1e9?"$"+(n/1e9).toFixed(2)+"B":n>=1e6?"$"+(n/1e6).toFixed(2)+"M":"$"+n.toFixed(0);
const pct=n=>n==null?"-":(n>=0?"+":"")+n.toFixed(2)+"%";
const pcls=n=>n>=0?"up":"down";
async function j(u){const r=await fetch(u);const b=await r.json();if(!r.ok)throw new Error(b.error||r.status);return b}
let DATA=null,TAB=PRESETS[0];
function tabs(){document.getElementById("tabs").innerHTML=PRESETS.map(p=>
  \`<button class="\${p===TAB?"active":""}" onclick="TAB='\${p}';render()">\${p} (\${DATA.results[p].length})</button>\`).join("")}
function render(){
 tabs();
 const rows=DATA.results[TAB];
 document.getElementById("table").innerHTML=rows.length?
  \`<table><tr><th>#</th><th>Asset</th><th>Price</th><th>24h</th><th>7d</th><th>Volume 24h</th><th>Mcap</th></tr>\`+
  rows.slice(0,25).map(q=>\`<tr><td>\${q.rank}</td><td>\${q.symbol} <span style="color:#8b93a1">\${q.name}</span></td>
  <td>\${q.price>=1?q.price.toFixed(2):q.price.toPrecision(4)}</td>
  <td class="\${pcls(q.percentChange24h)}">\${pct(q.percentChange24h)}</td>
  <td class="\${pcls(q.percentChange7d)}">\${pct(q.percentChange7d)}</td>
  <td>\${money(q.volume24h)}</td><td>\${money(q.marketCap)}</td></tr>\`).join("")+\`</table>\`
  :'<div class="err">no hits in this preset</div>'}
(async function(){
 try{
  const [s,g,r]=await Promise.all([j("/api/screen"),j("/api/global"),j("/api/radar")]);
  DATA=s;
  document.getElementById("dom").textContent=(g.btcDominance??0).toFixed(1)+"%";
  document.getElementById("cap").textContent="total "+money(g.totalMarketCap);
  document.getElementById("mcap").innerHTML=\`<span class="\${pcls(g.totalVolume24h)}">\${money(g.totalVolume24h)}</span>\`;
  document.getElementById("vol").textContent="24h volume · "+(g.activeCryptos??"-")+" active coins";
  document.getElementById("new").textContent="+"+(r.listedInWindow??r.newSinceSnapshot);
  document.getElementById("chains").textContent=(r.windowByChain||[]).slice(0,4).map(c=>c[0]+" "+c[1]).join(" · ")||r.note;
  document.getElementById("recent").innerHTML=(r.recent||[]).slice(0,7).map(x=>
    "<div>"+x.symbol+' <span style="color:#8b93a1">'+x.name.slice(0,20)+'</span> <span style="color:#f7931a">'+(x.dateAdded||"").slice(0,10)+"</span> "+(x.chain||"")+"</div>").join("");
  render();
 }catch(e){document.getElementById("table").innerHTML='<div class="err">'+e.message+"</div>"}
})();
</script></body></html>`;

export async function serve() {
  const cmc = cmcClient();
  const server = createServer(async (req, res) => {
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (req.url === "/" ) {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(HTML);
      }
      if (req.url === "/api/screen") {
        const rows = await fetchListings(cmc, { pages: 3 });
        return send(200, { scanned: rows.length, results: screen(rows) });
      }
      if (req.url === "/api/radar") return send(200, await radar(cmc, { days: 30 }));
      if (req.url === "/api/global") {
        const r = await cmc.globalMetrics();
        const q = r.data?.quote?.USD || {};
        return send(200, {
          btcDominance: r.data?.btc_dominance,
          ethDominance: r.data?.eth_dominance,
          totalMarketCap: q.total_market_cap,
          totalVolume24h: q.total_volume_24h,
          activeCryptos: r.data?.active_cryptocurrencies,
        });
      }
      send(404, { error: "not found" });
    } catch (e) {
      send(500, { error: e.message });
    }
  });
  server.listen(PORT, () => console.log(`trench-radar UI http://localhost:${PORT}`));
}