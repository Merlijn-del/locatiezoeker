/* Landelijke startpagina: alle gemeenten, klik voor de webkaart van een gemeente. Data in landelijk-data.js. */
(function () {
  const D = window.NL;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nl = (x, d = 0) => Number(x).toLocaleString("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const G = D.gemeenten.features.map((f) => f.properties);
  const klaar = G.filter((g) => g.klaar);
  const heeft = (g) => g.klaar && g.best != null;
  const P = (g) => g.prio ?? g.best;                    // nationale prioriteit; oude data zonder: de score
  const pct = (x) => (x == null ? "onbekend" : `${x > 0 ? "+" : ""}${nl(x, 1)} %`);

  // kleurschaal over de spreiding van de nationale prioriteit (5e–95e percentiel), zodat verschillen zichtbaar zijn
  const sc = klaar.filter(heeft).map(P).sort((a, b) => a - b);
  const lo = sc.length ? sc[Math.floor(sc.length * 0.05)] : 0, hi = sc.length ? sc[Math.floor(sc.length * 0.95)] : 100;
  $("#legend .scale").innerHTML = `<span>${nl(lo)}</span><span>${nl(hi)}</span>`;
  const STOPS = ["#fff4d6", "#f4d27a", "#9cc86b", "#3f9a68", "#0f5c4e"];
  const kleurExpr = ["case", ["!", ["get", "klaar"]], "#e4e8ec", ["==", ["get", "best"], null], "#8f99a4",
    ["interpolate", ["linear"], ["coalesce", ["get", "prio"], ["get", "best"]], ...STOPS.flatMap((c, i) => [lo + (hi - lo) * i / (STOPS.length - 1), c])]];

  $("#kpis").innerHTML = `<div><b>${klaar.length}</b><span>van ${G.length} gemeenten</span></div>
    <div><b>± ${nl(klaar.reduce((s, g) => s + g.woningen, 0))}</b><span>woningen (indicatie)</span></div>
    <div><b>${nl(D.locaties.length)}</b><span>top-locaties</span></div>`;
  $("#gemaakt").textContent = `Bijgewerkt op ${D.datum}.`;
  // demo (GitHub Pages): alleen een paar gemeenten hebben hun eigen kaart; de rest toont de landelijke uitkomst
  const DEMO = D.demo ? new Set(D.demo) : null;
  const open = (slug) => !DEMO || DEMO.has(slug);
  const demoNamen = () => G.filter((g) => DEMO && DEMO.has(g.slug)).map((g) => g.naam).join(", ").replace(/, ([^,]*)$/, " en $1");
  if (DEMO) {
    const namen = G.filter((g) => DEMO.has(g.slug)).sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
    // eerste indruk: wat het is, waarom het klopt, en direct iets om aan te klikken
    const eerste = namen.find((g) => g.slug === "ede") || namen[0];
    $("#demo").innerHTML = `<div class="pitch"><b>Woningbouwlocaties zoeken met alleen open data</b>
      <ul class="demopunten">
        <li><b>Heel Nederland</b>: ${nl(G.length)} gemeenten, ruim 20 open bronnen (PDOK, BAG, BRK, AHN, RIVM, BRO, RCE, CBS)</li>
        <li><b>Exacte grenzen</b>: langs kadastrale percelen; wegen, water en gebouwen met erf eruit gesneden</li>
        <li><b>Getoetst aan echte plannen</b>: 56 % van de uitbreidingsplannen in Noord-Holland en Utrecht valt in de beste 25 %</li>
        <li><b>Rapport per locatie</b> met de officiële kaarten van RIVM, RVO, Rijkswaterstaat en RCE</li>
      </ul>
      <a class="btn primary" href="${encodeURIComponent(eerste.slug)}/web/index.html?rapport=1" target="_blank" rel="noopener">Bekijk een locatierapport</a></div>
      <div class="meta demouitleg">Demo: de volledige gemeentekaart is te openen voor</div>
      <div class="demoknoppen">${namen.map((g) => `<a class="btn outline" href="${encodeURIComponent(g.slug)}/web/index.html">${esc(g.naam)}</a>`).join("")}</div>`;
    $("#demo").hidden = false;
    if (D.repo) $("#repo").innerHTML = `Code, werkwijze en toets aan echte plannen: <a href="${esc(D.repo)}" target="_blank" rel="noopener">${esc(D.repo.replace("https://", ""))}</a>`;
  }
  if (D.disclaimer) $("#disclaimer").textContent = D.disclaimer;

  const map = new maplibregl.Map({
    container: "map", attributionControl: { compact: false }, bounds: [[3.3, 50.72], [7.25, 53.6]], fitBoundsOptions: { padding: 20 },
    minZoom: 6, maxZoom: 15, dragRotate: false, pitchWithRotate: false,
    style: { version: 8, sources: {
      bg: { type: "raster", tileSize: 256, maxzoom: 19, tiles: ["https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png"],
        attribution: '<a href="https://www.pdok.nl" target="_blank" rel="noopener">PDOK</a> / Kadaster · © OpenStreetMap-bijdragers' },
      gem: { type: "geojson", data: D.gemeenten, promoteId: "slug" },
      "sel-loc": { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      loc: { type: "geojson", data: { type: "FeatureCollection", features: D.locaties.map((t) => ({ type: "Feature",
        geometry: { type: "Point", coordinates: t.xy }, properties: { slug: t.slug, rang: t.rang, naam: t.naam } })) } },
    }, layers: [
      { id: "bg", type: "raster", source: "bg" },
      { id: "gem-fill", type: "fill", source: "gem", paint: { "fill-color": kleurExpr,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 9, ["case", ["boolean", ["feature-state", "hover"], false], 0.95, 0.75], 12, 0.15] } },
      { id: "gem-line", type: "line", source: "gem", paint: { "line-color": "#ffffff", "line-width": 0.6 } },
      { id: "gem-sel", type: "line", source: "gem", filter: ["==", ["get", "slug"], ""], paint: { "line-color": "#12395e", "line-width": 2.5 } },
      { id: "sel-loc-fill", type: "fill", source: "sel-loc", paint: { "fill-color": "#c8102e", "fill-opacity": 0.12 } },
      { id: "sel-loc", type: "line", source: "sel-loc", paint: { "line-color": "#c8102e", "line-width": 3 } },
      { id: "loc", type: "circle", source: "loc", minzoom: 9, paint: { "circle-radius": 5, "circle-color": "#b0175b",
        "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } },
    ] },
  });
  map.touchZoomRotate.disableRotation();
  // kaartacties van vóór het laden bewaren tot de kaart klaar is (anders doen knoppen in de lijst niets)
  let kaartKlaar = false; const wacht = [];
  const opKaart = (f) => (kaartKlaar ? f() : wacht.push(f));
  map.on("load", () => { kaartKlaar = true; const kl = document.getElementById("kaartLaden"); if (kl) kl.remove(); wacht.splice(0).forEach((f) => f()); });
  // 'nog niet berekend' gearceerd, 'geen geschikte locatie' effen grijs: zo zijn ze niet te verwarren
  map.on("load", () => {
    const c = document.createElement("canvas"); c.width = c.height = 8;
    const x = c.getContext("2d"); x.fillStyle = "#f3f5f7"; x.fillRect(0, 0, 8, 8);
    x.strokeStyle = "#a9b3bd"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 8); x.lineTo(8, 0); x.moveTo(-2, 2); x.lineTo(2, -2);
    x.moveTo(6, 10); x.lineTo(10, 6); x.stroke();
    map.addImage("arcering", { width: 8, height: 8, data: x.getImageData(0, 0, 8, 8).data });
    map.addLayer({ id: "gem-open", type: "fill", source: "gem", filter: ["!", ["get", "klaar"]],
      paint: { "fill-pattern": "arcering", "fill-opacity": 0.9 } }, "gem-line");
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");

  const link = (g, pad) => `${encodeURIComponent(g.slug)}/${pad}`;
  // klik op een berekende gemeente = meteen naar de kaart (met rang: die locatie direct open)
  const ga = (slug, rang) => {
    if (!open(slug)) { showTab($("#t-gem")); kies(slug, true); return; }
    location.href = `${encodeURIComponent(slug)}/web/index.html${rang ? `?loc=${rang}` : ""}`;
  };
  const bySlug = Object.fromEntries(G.map((g) => [g.slug, g]));
  function bbox(geom) {
    let w = 180, s = 90, e = -180, n = -90;
    const walk = (c) => (typeof c[0] === "number" ? (w = Math.min(w, c[0]), e = Math.max(e, c[0]),
      s = Math.min(s, c[1]), n = Math.max(n, c[1])) : c.forEach(walk));
    walk(geom.coordinates);
    return [[w, s], [e, n]];
  }
  function kies(slug, fly) {
    const f = D.gemeenten.features.find((x) => x.properties.slug === slug);
    if (!f) return;
    const g = f.properties;
    opKaart(() => { map.setFilter("gem-sel", ["==", ["get", "slug"], slug]);
      if (fly) map.fitBounds(bbox(f.geometry), { padding: 60, duration: 800 }); });
    const top = D.locaties.filter((t) => t.slug === slug).slice(0, 3);
    $("#keuze").innerHTML = `<div class="gemkaart"><h2>${esc(g.naam)}</h2><div class="meta">${esc(g.provincie)}</div>
      ${heeft(g) ? `<div class="dkpis"><div><b>${nl(P(g))}</b><span>nationale prioriteit</span></div><div><b>${g.n}</b><span>locaties</span></div>
        <div><b>± ${nl(g.woningen)}</b><span>woningen</span></div></div>
        <p class="meta">Verwachte bevolkingsgroei 2025–2040: ${pct(g.groei)} (CBS/PBL).</p>
        ${top.length ? `<ol class="mini">${top.map((t) => `<li><button type="button" class="minilok" data-slug="${esc(t.slug)}" data-rang="${t.rang}"><span class="nr">${t.rang}</span>${esc(t.naam)} <b>${nl(t.score)}</b><span class="rap">${t.pas ? "Rapport ›" : "Bekijk ›"}</span></button></li>`).join("")}</ol>` : ""}
        ${open(g.slug) ? `<div class="dactions"><a class="btn primary" href="${link(g, "web/index.html")}">Open kaart van ${esc(g.naam)}</a>
          <a class="btn outline" href="${link(g, "rapport.html")}" target="_blank" rel="noopener">Rapport</a>
          <a class="btn outline" href="${link(g, "kaart.pdf")}" download>Kaart (PDF)</a></div>`
          : `<p class="hint">De volledige kaart van ${esc(g.naam)} zit niet in deze demo. Klik op een locatie hierboven voor het rapport van die plek.</p>`}`
        : `<p class="hint">${g.klaar ? "Geen locatie die aan alle voorwaarden voldoet (alles uitgesloten of te klein)." : "Voor deze gemeente is de analyse nog niet gedraaid."}</p>`}</div>`;
    $("#keuze").hidden = false;
    $$("#keuze .minilok").forEach((b) => b.addEventListener("click", () => toonLoc(locVan(b.dataset.slug, b.dataset.rang))));
    $("#tab-gem").scrollTo({ top: 0, behavior: "smooth" });
  }

  // één locatie: kaartje in de zijbalk met het rapport van alleen die plek (werkt ook buiten de demogemeenten)
  const BRONNEN = "PDOK (Kadaster, RVO, Rijkswaterstaat, ProRail, BRO), RIVM, RCE, CBS/PBL, OpenStreetMap";
  const locVan = (slug, rang) => D.locaties.find((t) => t.slug === slug && String(t.rang) === String(rang));
  function inhoud(t) {
    const tl = (t.pas && t.pas.toelichting) || {};
    const LBL = { geluid: "Geluid", natura2000: "Natura 2000", overstroming: "Overstroming", wateroverlast: "Wateroverlast",
      ov: "Openbaar vervoer", voorzieningen: "Voorzieningen", aansluiting: "Aansluiting op een kern", geur: "Geur", lucht: "Luchtkwaliteit", veiligheid: "Externe veiligheid" };
    return `<div class="dhead"><span class="nr">${t.rang}</span><div><h2>${esc(t.naam)}</h2>
      <div class="sub">${esc(t.gemeente)}${t.pas && t.pas.landgebruik ? ` · ${esc(t.pas.landgebruik)}` : ""}</div></div></div>
      <div class="dkpis"><div><b>${nl(t.prio ?? t.score)}</b><span>nationale prioriteit</span></div><div><b>${nl(t.score)}</b><span>score</span></div>
        <div><b>${nl(t.ha, 1)}</b><span>hectare</span></div><div><b>± ${nl(t.woningen)}</b><span>woningen</span></div></div>
      <p class="meta">Verwachte bevolkingsgroei 2025–2040: ${pct(t.groei)} (${esc(t.groei_bron || "CBS/PBL")}).${t.sterk && t.sterk.length ? ` Sterk: ${esc(t.sterk.join(", "))}.` : ""}</p>
      ${t.pas && t.pas.onderbouwing ? `<p>${esc(t.pas.onderbouwing)}</p>` : ""}
      ${Object.keys(tl).length ? `<table class="pp-tab"><tr><th>Criterium</th><th>Op de locatie</th></tr>${Object.entries(tl).map(([k, v]) =>
        `<tr><td>${esc(LBL[k] || k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>` : ""}`;
  }
  function rapport(t) { if (t && t.pas) Paspoort.openen(`${t.slug}:${t.rang}`); }
  function rapportTonen(t) {
    Paspoort.tonen({ p: { naam: t.naam, toelichting: t.pas.toelichting || {}, archeologie: t.pas.archeologie, erfgoed: t.pas.erfgoed },
      geom: t.pas.geo, gemeente: t.gemeente, inhoud: inhoud(t), datum: D.datum, bronnen: BRONNEN, disclaimer: D.disclaimer,
      css: new URL("_gedeeld/app.css", location.href).href });
  }
  function toonLoc(t) {
    if (!t) return;
    const opTop = !$("#tab-top").hidden;
    let box = opTop ? $("#lokeuze") : $("#keuze");
    if (opTop && !box) { box = document.createElement("div"); box.id = "lokeuze"; $("#tab-top").prepend(box); }
    const g = bySlug[t.slug];
    box.innerHTML = `<div class="gemkaart">${opTop ? `<button type="button" class="back" id="lokDicht">× Sluiten</button>` : ""}
      <h2>${esc(t.naam)}</h2><div class="meta">${esc(t.gemeente)} · locatie ${t.rang} · ${nl(t.ha, 1)} ha · ± ${nl(t.woningen)} woningen</div>
      <div class="dkpis"><div><b>${nl(t.prio ?? t.score)}</b><span>nationale prioriteit</span></div><div><b>${nl(t.score)}</b><span>score in ${esc(t.gemeente)}</span></div></div>
      ${t.sterk && t.sterk.length ? `<p class="meta waarom">${esc(t.sterk.join(" · "))}</p>` : ""}
      <div class="dactions">${t.pas ? `<button type="button" class="btn primary" id="lokRap">Rapport van deze locatie</button>` : ""}
        ${open(t.slug) ? `<a class="btn outline" href="${link(g, `web/index.html?loc=${t.rang}`)}">Open kaart van ${esc(t.gemeente)}</a>` : ""}</div>
      ${open(t.slug) ? "" : `<p class="hint">De volledige kaart en het locatierapport met bronkaarten zitten in deze demo bij ${demoNamen()}.</p>`}</div>`;
    box.hidden = false;
    const rb = box.querySelector("#lokRap"); if (rb) rb.addEventListener("click", () => rapport(t));
    const dk = box.querySelector("#lokDicht"); if (dk) dk.addEventListener("click", () => { box.hidden = true; });
    box.scrollIntoView({ block: "start", behavior: "smooth" });
    opKaart(() => {
      map.getSource("sel-loc").setData(t.pas && t.pas.geo ? { type: "Feature", properties: {}, geometry: t.pas.geo } : { type: "FeatureCollection", features: [] });
      if (t.pas && t.pas.geo) map.fitBounds(bbox(t.pas.geo), { padding: 120, maxZoom: 15, duration: 800 });
      else if (t.xy) map.flyTo({ center: t.xy, zoom: 13 });
    });
  }

  let PROV = "";
  const provs = [...new Set(G.map((g) => g.provincie))].sort((a, b) => a.localeCompare(b, "nl"));
  $$(".f-prov").forEach((sel) => {
    sel.insertAdjacentHTML("beforeend", provs.map((p) => `<option>${esc(p)}</option>`).join(""));
    sel.addEventListener("change", () => { PROV = sel.value; $$(".f-prov").forEach((o) => (o.value = PROV));
      renderLijst($("#zoek").value); renderTop(); });
  });
  function renderLijst(q = "") {
    const s = q.trim().toLowerCase();
    const rows = G.filter((g) => (!s || g.naam.toLowerCase().includes(s)) && (!PROV || g.provincie === PROV))
      .sort((a, b) => (s ? a.naam.localeCompare(b.naam, "nl") : (open(b.slug) - open(a.slug)) || (heeft(b) ? P(b) : -1) - (heeft(a) ? P(a) : -1) || a.naam.localeCompare(b.naam, "nl")));
    $("#gemlijst").innerHTML = rows.slice(0, s ? 50 : 400).map((g) => `<li><button type="button" class="card" data-slug="${esc(g.slug)}">
      <span class="nr" style="background:${heeft(g) && open(g.slug) ? "#12395e" : "#9aa5b0"}">${esc(g.naam[0])}</span>
      <span><span class="naam">${esc(g.naam)}</span><span class="meta">${esc(g.provincie)}${heeft(g) ? ` · ${g.n} locaties · ± ${nl(g.woningen)} woningen` : g.klaar ? " · geen geschikte locatie" : " · nog niet berekend"}</span></span>
      <span class="score">${heeft(g) ? `<b>${nl(P(g))}</b><small>prioriteit</small>` : ""}</span></button></li>`).join("");
    $$("#gemlijst .card").forEach((b) => b.addEventListener("click", () =>
      heeft(bySlug[b.dataset.slug]) && open(b.dataset.slug) ? ga(b.dataset.slug) : kies(b.dataset.slug, true)));
  }
  $("#zoek").addEventListener("input", (e) => renderLijst(e.target.value));
  $("#zoek").addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = $("#gemlijst .card"); if (b) b.click(); } });
  renderLijst();

  const provVan = Object.fromEntries(G.map((g) => [g.slug, g.provincie]));
  function renderTop() {
    const minha = $("#t-minha").value === "" ? 0 : +$("#t-minha").value, stab = $("#t-stabiel").checked;
    const minw = $("#t-minw").value === "" ? 0 : +$("#t-minw").value, sort = $("#t-sort").value;
    const key = { prio: (t) => t.prio ?? t.score, woningen: (t) => t.woningen, score: (t) => t.score, groei: (t) => t.groei ?? -99 }[sort];
    const rows = D.locaties.filter((t) => (!PROV || provVan[t.slug] === PROV) && t.ha >= minha && t.woningen >= minw
      && (!stab || (t.stabiel ?? 0) >= 80)).sort((a, b) => key(b) - key(a));
    const lbl = { prio: "prioriteit", woningen: "woningen", score: "score", groei: "groei" }[sort];
    const waarde = (t) => (sort === "woningen" ? nl(t.woningen) : sort === "score" ? nl(t.score) : sort === "groei" ? pct(t.groei) : nl(t.prio ?? t.score));
    $("#topLeeg").hidden = rows.length > 0;
    $("#toplijst").innerHTML = rows.slice(0, 100).map((t, i) => `<li><button type="button" class="card" data-slug="${esc(t.slug)}" data-rang="${t.rang}">
    <span class="nr">${i + 1}</span><span><span class="naam">${esc(t.naam)}</span><span class="meta">${esc(t.gemeente)} · ${nl(t.ha, 1)} ha · ± ${nl(t.woningen)} woningen · groei ${pct(t.groei)}</span>${t.sterk && t.sterk.length ? `<span class="meta waarom">${esc(t.sterk.join(" · "))}</span>` : ""}</span>
    <span class="score"><b>${waarde(t)}</b><small>${lbl}</small></span></button></li>`).join("");
    $$("#toplijst .card").forEach((b) => b.addEventListener("click", () => toonLoc(locVan(b.dataset.slug, b.dataset.rang))));
  }
  $("#t-minha").addEventListener("input", renderTop);
  $("#t-stabiel").addEventListener("input", renderTop);
  $("#t-minw").value = D.min_woningen ?? 100;
  $("#t-minw").addEventListener("input", renderTop);
  $("#t-sort").addEventListener("change", renderTop);
  if (D.gewichten) $("#t-uitleg").textContent = `Nationale prioriteit = ${nl(D.gewichten.score * 100)} % score
    (zonder ${(D.ongelijk || []).join(", ")}: niet overal even goed gemeten) + ${nl(D.gewichten.vraag * 100)} % woningvraag
    (bevolkingsgroei 2025–2040, CBS/PBL) + ${nl(D.gewichten.omvang * 100)} % omvang (aantal woningen).`;
  renderTop();

  let hover = null;
  map.on("mousemove", "gem-fill", (e) => {
    map.getCanvas().style.cursor = "pointer";
    const id = e.features[0].id;
    if (hover !== null && hover !== id) map.setFeatureState({ source: "gem", id: hover }, { hover: false });
    hover = id;
    map.setFeatureState({ source: "gem", id }, { hover: true });
  });
  map.on("mouseleave", "gem-fill", () => { map.getCanvas().style.cursor = "";
    if (hover !== null) map.setFeatureState({ source: "gem", id: hover }, { hover: false }); hover = null; });
  const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  map.on("mousemove", "gem-fill", (e) => { const g = e.features[0].properties;
    tip.setLngLat(e.lngLat).setHTML(`<b>${esc(g.naam)}</b><br>${heeft(g) ? `nationale prioriteit ${nl(P(g))} · groei ${pct(g.groei)}<br><small>Klik om de kaart te openen</small>` : g.klaar ? "geen geschikte locatie" : "nog niet berekend"}`).addTo(map); });
  map.on("mouseleave", "gem-fill", () => tip.remove());
  map.on("click", (e) => {
    const loc = map.queryRenderedFeatures(e.point, { layers: ["loc"] })[0];
    if (loc) return toonLoc(locVan(loc.properties.slug, loc.properties.rang));
    const gem = map.queryRenderedFeatures(e.point, { layers: ["gem-fill"] })[0];
    if (!gem) return;
    if (heeft(bySlug[gem.properties.slug])) return ga(gem.properties.slug);
    showTab($("#t-gem")); kies(gem.properties.slug, false); $("#tab-gem").scrollTop = 0;
  });
  map.on("mouseenter", "loc", () => (map.getCanvas().style.cursor = "pointer"));

  const tabs = $$('[role="tab"]');
  function showTab(btn) {
    tabs.forEach((t) => { const on = t === btn; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on; });
  }
  tabs.forEach((t, i) => { t.addEventListener("click", () => showTab(t));
    t.addEventListener("keydown", (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; showTab(n); n.focus(); } }); });
  // ?rapport=soest:1: deze pagina is het locatiepaspoort van die locatie
  const rq = Paspoort.vraag();
  if (rq) { const [sl, rg] = rq.split(":"); const t = locVan(sl, rg);
    if (t && t.pas) { try { map.remove(); } catch (e) { /* kaart niet nodig */ } Paspoort.laden(); rapportTonen(t); } }
})();
