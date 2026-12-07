// Locatiepaspoort: één pagina per locatie met de officiële bronkaarten. Gedeeld door de gemeentekaart (app.js)
// en de landelijke kaart (landelijk.js). Alles komt van open PDOK-, RIVM- en RCE-diensten; geen server nodig.
window.Paspoort = (() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function toRD(lon, lat) {
    const dF = 0.36 * (lat - 52.15517440), dL = 0.36 * (lon - 5.38720621);
    const R = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705],
      [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
    const S = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788],
      [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
    const sum = (T) => T.reduce((s, [p, q, c]) => s + c * dF ** p * dL ** q, 0);
    return [155000 + sum(R), 463000 + sum(S)];
  }
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  // schaalstok + noordpijl als SVG-elementen; m = meters per pixel in een kaart van W × H
  // u = SVG-eenheden per schermpixel, zodat tekst en stok op elk formaat even groot ogen
  function kaartTekens(W, H, m, noord, u) {
    const doel = W * m / 5, L = [25, 50, 100, 200, 250, 500, 1000, 2000, 5000].reduce((a, b) => (Math.abs(b - doel) < Math.abs(a - doel) ? b : a));
    const w = L / m, x = 10 * u, y = H - 10 * u, t = L >= 1000 ? `${L / 1000} km` : `${L} m`;
    return `<g class=pp-schaalstok style="font-size:${10 * u}px"><rect x="${x - 6 * u}" y="${y - 18 * u}" width="${w + 12 * u + 6 * u * t.length}" height="${26 * u}" rx="${3 * u}"/>
      <rect class=z x="${x}" y="${y - 4 * u}" width="${w / 2}" height="${4 * u}"/><rect class=w x="${x + w / 2}" y="${y - 4 * u}" width="${w / 2}" height="${4 * u}" style="stroke-width:${u}"/>
      <text x="${x}" y="${y - 7 * u}">0</text><text x="${x + w}" y="${y - 7 * u}" text-anchor="middle">${t}</text></g>` +
      (noord ? `<g class=pp-noord transform="translate(${W - 24 * u},${24 * u}) scale(${u})" style="font-size:10px"><circle r="16"/><path d="M0,-12 L6,5 L0,1 L-6,5Z"/><text y="14" text-anchor="middle">N</text></g>` : "");
  }
  // Bronkaarten voor het locatiepaspoort: per criterium de officiële kaart van de bron met haar eigen legenda,
  // plus de gemeten waarde op de locatie. Alleen "waarom grond afvalt" is eigen analyse.
  const BRON = [
    { id: "geluid", titel: "Geluid, alle bronnen (Lden)", bron: "RIVM Atlas Leefomgeving", url: "https://data.rivm.nl/geo/alo/wms", laag: "rivm_Geluid_lden_allebronnen_actueel" },
    { id: "lucht", titel: "Luchtkwaliteit, stikstofdioxide (NO₂)", bron: "RIVM, jaargemiddelde", url: "https://data.rivm.nl/geo/alo/wms", laag: "rivm_jaargemiddeld_NO2_actueel" },
    { id: "natura2000", titel: "Natura 2000-gebieden", bron: "RVO via PDOK", url: "https://service.pdok.nl/rvo/natura2000/wms/v1_0", laag: "natura2000", wijd: true, dek: 1 },
    { id: "overstroming", titel: "Overstromingsgebieden", bron: "Rijkswaterstaat (ROR) via PDOK", url: "https://service.pdok.nl/rws/overstromingen-risicogebied/wms/v1_0", laag: "NZ.RiskZone", ruim: 2500 },
    { id: "wateroverlast", titel: "Maaiveldhoogte (AHN4)", bron: "Rijkswaterstaat via PDOK", url: "https://service.pdok.nl/rws/ahn/wms/v1_0", laag: "dtm_05m", ahn: true },
    { id: "ov", titel: "Spoor en stations", bron: "ProRail via PDOK", url: "https://service.pdok.nl/prorail/spoorwegen/wms/v1_0", laag: "spooras,station", ruim: 2500, dek: 1 },
    { id: "archeologie", titel: "Archeologische trefkans (IKAW)", bron: "Rijksdienst voor het Cultureel Erfgoed", url: "https://services.rce.geovoorziening.nl/ikaw/wms", laag: "IKAW3Indicatievekaartarcheologischewaarden2008", px: (span) => Math.max(40, Math.floor(span / 8)), tekst: (p) => p.archeologie },   // IKAW tekent pas vanaf 1:25.000
    { id: "erfgoed", titel: "Rijksmonumenten en beschermde gezichten", bron: "RCE via PDOK", url: "https://service.pdok.nl/rce/ps-ch/wms/v1_0", laag: "PS.ProtectedSite", dek: 1, ruim: 1200, tekst: (p) => p.erfgoed },
  ];
  // AHN-legenda van PDOK is 49 klassen lang; hier compact als kleurverloop met dezelfde kleuren
  const AHN = ["#082c7b", "#10698c", "#18a284", "#08cf31", "#00db00", "#7bef00", "#efff00", "#f7cf08", "#ef9a10", "#d66d29", "#c65139"];
  const legUrl = (b) => `${b.url}?request=GetLegendGraphic&service=WMS&version=1.1.1&layer=${b.laag.split(",").pop()}&format=image/png`;
  // grijze BRT-achtergrondkaart (PDOK WMTS, RD-tegels) voor een RD-kader, als dataURL
  async function ondergrond(bb, N) {
    const X0 = -285401.92, Y0 = 903401.92, span = bb[2] - bb[0];
    let z = 0; while (z < 14 && 3440.64 / 2 ** (z + 1) >= span / N / 1.4) z++;
    const res = 3440.64 / 2 ** z, T = 256 * res;
    const cv = document.createElement("canvas"); cv.width = cv.height = N;
    const g = cv.getContext("2d"), sc = N / span, taken = [];
    for (let tx = Math.floor((bb[0] - X0) / T); tx <= Math.floor((bb[2] - X0) / T); tx++)
      for (let ty = Math.floor((Y0 - bb[3]) / T); ty <= Math.floor((Y0 - bb[1]) / T); ty++)
        taken.push(new Promise((ok) => { const im = new Image(); im.crossOrigin = "anonymous";
          im.onload = () => { const x = Math.floor((X0 + tx * T - bb[0]) * sc), y = Math.floor((bb[3] - (Y0 - ty * T)) * sc);
            g.drawImage(im, x, y, Math.ceil(T * sc) + 1, Math.ceil(T * sc) + 1); ok(); };   // 1 px overlap: geen naden
          im.onerror = ok; im.src = `https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:28992/${z}/${tx}/${ty}.png`; }));
    await Promise.all(taken);
    try { return cv.toDataURL("image/jpeg", 0.88); } catch (e) { return ""; }
  }
  async function kaarten(geom, p, extra) {
    const tl = p.toelichting || {};
    const rings = [];
    const walk = (c) => (typeof c[0][0] === "number" ? rings.push(c.map(([lo, la]) => toRD(lo, la))) : c.forEach(walk));
    walk(geom.coordinates);
    const xs = rings.flat().map((q) => q[0]), ys = rings.flat().map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const wmsUrl = (url, laag, b, W, H, transp) => `${url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${laag}&STYLES=&CRS=EPSG:28992&BBOX=${b.map((v) => v.toFixed(0)).join(",")}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/${transp || laag === "top10nl" ? "png" : "jpeg"}${transp ? "&TRANSPARENT=true" : ""}`;
    const TOP = "https://service.pdok.nl/brt/top10nl/wms/v1_0", FOTO = "https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0";
    const omtrek = (bx0, by1, sc) => rings.map((r) => `<polygon points="${r.map(([x, y]) =>
      `${((x - bx0) * sc).toFixed(1)},${((by1 - y) * sc).toFixed(1)}`).join(" ")}"/>`).join("");
    // situatiekaart: luchtfoto van de wijde omgeving, liggend formaat
    const SW = 1280, SH = 720, sHalfW = Math.max(ext * 1.1, 700), sHalfH = sHalfW * SH / SW, ssc = SW / (2 * sHalfW);
    const sb = [cx - sHalfW, cy - sHalfH, cx + sHalfW, cy + sHalfH];
    const situatie = `<figure class=pp-sit><div class=pp-kaart style="aspect-ratio:${SW}/${SH}"><img src="${wmsUrl(FOTO, "Actueel_orthoHR", sb, SW, SH)}" alt="Luchtfoto van de locatie en omgeving">
      <svg viewBox="0 0 ${SW} ${SH}" class=pp-lijn>${omtrek(sb[0], sb[3], ssc)}${kaartTekens(SW, SH, 1 / ssc, true, SW / 780)}</svg></div>
      <figcaption>Situatie · luchtfoto PDOK (actueel), rand van de locatie in rood</figcaption></figure>`;
    // vierkant kader rond de locatie met halve breedte `half` (m)
    const N = 560;
    const kader = (half) => { const bx0 = cx - half, by1 = cy + half, sc = N / (2 * half);
      return { half, bx0, by1, sc, bb: [bx0, cy - half, cx + half, by1],
        lijn: `<svg viewBox="0 0 ${N} ${N}" class=pp-lijn>${omtrek(bx0, by1, sc)}${ext * sc < 16 ? `<circle class=pp-pin cx="${N / 2}" cy="${N / 2}" r="${N / 380 * 7}"/>` : ""}${kaartTekens(N, N, 1 / sc, true, N / 380)}</svg>` }; };
    const dicht = kader(ext / 2 + 300);
    const kaders = BRON.map((b) => {
      let half = dicht.half;
      if (b.ruim) half = Math.max(half, b.ruim);
      if (b.wijd) {                                        // "740 m tot …" of "6,3 km tot …": in meters
        const mt = String(tl.natura2000 || "").replace(".", "").replace(",", ".").match(/([\d.]+)\s*(km|m)\b/);
        const d = mt ? parseFloat(mt[1]) * (mt[2] === "km" ? 1000 : 1) : 5000;
        half = Math.min(20000, Math.max(3000, d * 1.45));
      }
      return half === dicht.half ? dicht : kader(half);
    });
    await Promise.all([dicht, ...new Set(kaders)].map(async (k) => { if (!k.bg) k.bg = await ondergrond(k.bb, N); }));
    const paneel = (k, titel, bron, waarde, lagen, legenda, grijs = true) => `<figure class=pp-k>
      <div class=pp-kaart><img class="pp-bg${grijs ? " grijs" : ""}" src="${grijs ? k.bg : wmsUrl(FOTO, "Actueel_orthoHR", k.bb, N, N)}" alt="">${lagen}${k.lijn}</div>
      <figcaption><b>${esc(titel)}</b><span class=pp-bron>${esc(bron)}</span>${waarde ? `<div class=pp-waarde>Op de locatie: <b>${esc(waarde)}</b></div>` : ""}${legenda || ""}</figcaption></figure>`;
    const out = [paneel(dicht, "Luchtfoto", "PDOK, actueel", "", "", "", false)];
    if (extra) out.push(...(await extra({ dicht, N, paneel })));
    for (const [i, b] of BRON.entries()) {
      const k = kaders[i];
      const waarde = b.tekst ? b.tekst(p) : tl[b.id];
      const px = typeof b.px === "function" ? Math.min(N, b.px(2 * k.half)) : (b.px || N);
      const leg = b.ahn ? `<div class=pp-ramp style="background:linear-gradient(90deg,${AHN.join(",")})"></div><div class=pp-schaal><span>−8 m</span><span>0</span><span>5</span><span>10</span><span>20</span><span>50 m+ NAP</span></div>`
        : `<img class=pp-legimg src="${legUrl(b)}" alt="Legenda ${esc(b.titel)}">`;
      out.push(paneel(k, b.titel, b.bron, waarde, `<img class=pp-laag style="opacity:${b.dek || 0.75}" src="${wmsUrl(b.url, b.laag, k.bb, px, px, true)}" alt="">`, leg));
    }
    return { situatie, kaarten: out.join("") };
  }
  // o: { p (eigenschappen met naam en toelichting), geom (GeoJSON, WGS84), gemeente, inhoud (html), datum, bronnen,
  //      disclaimer, css (url van app.css), extra (optioneel: async ({dicht, N, paneel}) => [html]) }
  // Rapport in een eigen tabblad: een gewone link (?rapport=…) naar dezelfde pagina, die zichzelf dan als rapport
  // opbouwt. Geen script dat in een leeg venster schrijft; dat blokkeren sommige browsers, en dan blijft het tabblad leeg.
  function link(waarde) {
    const u = new URL(location.href);
    u.search = ""; u.hash = "";
    u.searchParams.set("rapport", waarde);
    return u.href;
  }
  function openen(waarde) {
    const w = window.open(link(waarde), "_blank");
    if (!w) location.href = link(waarde);                 // pop-up geblokkeerd: dan in dit tabblad
  }
  // vervangt de huidige pagina door het rapport (aangeroepen op de pagina met ?rapport=…)
  function laden() {
    document.title = "Locatiepaspoort wordt gemaakt…";
    document.body.innerHTML = "<p style='font:15px system-ui,sans-serif;padding:32px;color:#56636f'>Locatiepaspoort wordt gemaakt… de kaarten worden opgehaald bij PDOK, RIVM en RCE.</p>";
    document.body.style.cssText = "overflow:auto;height:auto;background:#fff";
  }
  async function tonen(o) {
    {
      let situatie = "", kaartHtml = "";
      try { ({ situatie, kaarten: kaartHtml } = await kaarten(o.geom, o.p, o.extra)); } catch (e) { console.warn("Locatiepaspoort zonder kaarten:", e); }
      const html = `<!doctype html><html lang=nl><head><meta charset=utf-8>
        <title>Locatiepaspoort ${esc(o.p.naam)} · ${esc(o.gemeente)}</title>
        <link rel=stylesheet href="${o.css}">
        <style>body{background:#fff;max-width:820px;margin:0 auto;padding:0 20px 40px;overflow:auto;height:auto}
        .pp-top{background:#12395e;color:#fff;padding:12px 20px;margin:0 -20px 18px;display:flex;justify-content:space-between;font-size:14px}
        .pp-img{width:100%;border:1px solid #d8dfe6;margin:10px 0} .pp-meta{color:#56636f;font-size:12.5px;margin-top:18px}
        .pp-print{float:right;margin:0 0 10px 12px;font:600 13px "Fira Sans",system-ui,sans-serif;background:#12395e;color:#fff;border:0;border-radius:4px;padding:8px 14px;cursor:pointer} @media print{.pp-print{display:none}}
        @page{size:A4;margin:14mm} @media print{.pp-top{background:#fff;color:#1b2733;border-bottom:2px solid #12395e}
        .crit li,.prog,.facts{break-inside:avoid}}
        .pp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px 16px;margin:8px 0 18px}
        .pp-k{margin:0;break-inside:avoid} .pp-kaart{position:relative;aspect-ratio:1;border:1px solid #d8dfe6;border-radius:4px;overflow:hidden;background:#f4f6f8}
        .pp-kaart img,.pp-lijn{position:absolute;inset:0;width:100%;height:100%} .pp-bg.grijs{opacity:.7} .pp-pin{fill:#c8102e;stroke:#fff;stroke-width:3}
        .pp-lijn polygon{fill:none;stroke:#c8102e;stroke-width:2.5;stroke-linejoin:round;filter:drop-shadow(0 0 1.5px #fff)}
        .pp-sit{margin:0 0 18px}.pp-sit figcaption{font-size:12px;color:#56636f;margin-top:5px}
        .pp-schaalstok rect{fill:#fff;opacity:.85}.pp-schaalstok rect.z{fill:#1b2733;opacity:1}.pp-schaalstok rect.w{fill:#fff;stroke:#1b2733;stroke-width:1;opacity:1}
        .pp-schaalstok text,.pp-noord text{font-family:"Fira Sans",system-ui,sans-serif;font-weight:600;fill:#1b2733}
        .pp-noord circle{fill:#fff;opacity:.9}.pp-noord path{fill:#1b2733}
        .pp-k figcaption{font-size:12.5px;margin-top:5px;color:#1b2733} .pp-bron{display:block;color:#56636f;font-size:11px} .pp-waarde{margin:3px 0 4px} .pp-legimg{display:block;max-width:100%;max-height:150px;margin-top:4px;zoom:.85} .pp-ramp{height:8px;border-radius:3px;margin-top:5px}
        .pp-schaal{display:flex;justify-content:space-between;color:#56636f;font-size:11px}
        .pp-leg{list-style:none;padding:0;margin:5px 0 0;columns:2;font-size:11px;color:#56636f} .pp-leg li{break-inside:avoid;margin:0 0 2px}
        .pp-leg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:-1px}
        @media(max-width:560px){.pp-grid{grid-template-columns:1fr}}</style></head><body>
        <div class=pp-top><b>Locatiezoeker woningbouw · Locatiepaspoort</b><span>${esc(o.gemeente)} · ${new Date().toLocaleDateString("nl-NL")}</span></div>
        <button onclick="print()" class=pp-print>Afdrukken of opslaan als PDF</button>
        ${situatie}
        ${o.inhoud}
        ${kaartHtml ? `<h2>Onderbouwing op de kaart</h2><p class=pp-meta>Officiële kaarten van de bronhouders met hun eigen legenda; rand van de locatie in rood. Ondergrond: BRT-achtergrondkaart (Kadaster, PDOK).</p><div class=pp-grid>${kaartHtml}</div>` : ""}
        <p class=pp-meta>Quickscan van ${esc(o.datum || "")}.${o.bronnen ? ` Bronnen: ${esc(o.bronnen)}.` : ""}</p>
        <p class=pp-meta><b>Disclaimer.</b> ${esc(o.disclaimer || "Indicatieve verkenning, geen planologisch besluit.")}</p>
        </body></html>`;
      document.open(); document.write(html); document.close();
    }
  }
  return { openen, laden, tonen, vraag: () => new URLSearchParams(location.search).get("rapport") };
})();
