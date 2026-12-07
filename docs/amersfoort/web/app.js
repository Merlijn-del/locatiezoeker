/* Locatiezoeker webkaart: statisch, alle data staan in data.js (window.LZ).
   MapLibre GL (WebGL): vloeiend zoomen en pannen. */
(function () {
  const D = window.LZ;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nl = (x, d = 0) => Number(x).toLocaleString("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
                  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* privé-venster */ } } };

  // kleur bij een score 0..1, zelfde verloop als de kaart
  const STOPS = [[255, 244, 214], [244, 210, 122], [156, 200, 107], [63, 154, 104], [15, 92, 78]];
  function kleur(v) {
    const t = Math.max(0, Math.min(1, v)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i;
    const c = STOPS[i].map((a, j) => Math.round(a + (STOPS[i + 1][j] - a) * f));
    return `rgb(${c.join(",")})`;
  }

  // ---------- kop en inleiding
  if (D.landelijk) $("#terugNL").hidden = false;
  if (D.disclaimer) $("#disclaimer").textContent = D.disclaimer;
  const feats = D.locaties.features;
  document.title = `Locatiezoeker woningbouw – ${D.gemeente}`;
  $("#ctx").textContent = `Gemeente ${D.gemeente} · quickscan ${D.datum || ""}`;
  $("#titel").textContent = `Kansrijke locaties in ${D.gemeente}`;
  function renderIntro(zicht) {
    $("#introTekst").textContent = zicht.length
      ? `De ${zicht.length} plekken die op alle criteria samen het best scoren. Klik op een locatie voor de onderbouwing en een rapport van alleen die locatie. De scores vergelijken plekken binnen deze gemeente; voor een vergelijking tussen gemeenten zie de landelijke kaart (nationale prioriteit).`
      : "Met deze criteria zijn geen locaties gevonden die groot genoeg zijn.";
    const totWon = zicht.reduce((s, p) => s + p.woningen, 0);
    $("#kpis").innerHTML = `<div><b>${zicht.length}</b><span>locaties</span></div>
      <div><b>± ${nl(totWon)}</b><span>woningen (indicatie)</span></div>
      <div><b>${nl(D.stats?.geschikt_ha ?? 0)} ha</b><span>niet uitgesloten</span></div>`;
  }
  let N = Math.min(feats.length, Number(new URLSearchParams(location.search).get("n")) || D.aantal || 10);

  // ---------- kaart
  const ATTR = '<a href="https://www.pdok.nl" target="_blank" rel="noopener">PDOK</a> / Kadaster · data: PDOK, RIVM, © OpenStreetMap-bijdragers';
  const tiles = (url, extra = "") => ({ type: "raster", tiles: [url], tileSize: 256, maxzoom: 19, attribution: extra + ATTR });
  const BASES = {
    grijs: tiles("https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png"),
    kleur: tiles("https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png"),
    luchtfoto: tiles("https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg",
      'Luchtfoto: <a href="https://www.beeldmateriaal.nl" target="_blank" rel="noopener">Beeldmateriaal Nederland</a> · '),
  };
  const corners = (b) => [[b[0][1], b[1][0]], [b[1][1], b[1][0]], [b[1][1], b[0][0]], [b[0][1], b[0][0]]];
  const sources = Object.fromEntries(Object.entries(BASES).map(([k, v]) => ["base_" + k, v]));
  const layers = Object.keys(BASES).map((k) => ({ id: "base_" + k, type: "raster", source: "base_" + k,
    layout: { visibility: k === "grijs" ? "visible" : "none" }, paint: { "raster-fade-duration": 150 } }));
  D.lagen.forEach((l) => {
    sources["laag_" + l.id] = { type: "image", url: l.src, coordinates: corners(l.bounds) };
    layers.push({ id: "laag_" + l.id, type: "raster", source: "laag_" + l.id,
      layout: { visibility: l.id === "totaal" ? "visible" : "none" },
      paint: { "raster-opacity": 0.85, "raster-resampling": "nearest", "raster-fade-duration": 0 } });
  });
  sources.grens = { type: "geojson", data: D.grens };
  sources.locaties = { type: "geojson", data: D.locaties, promoteId: "rang" };
  sources.stations = { type: "geojson", data: D.stations };
  const sel = (a, b) => ["case", ["boolean", ["feature-state", "sel"], false], a, b];
  layers.push(
    { id: "grens", type: "line", source: "grens", paint: { "line-color": "#1b2733", "line-width": 2 } },
    { id: "loc-fill", type: "fill", source: "locaties",
      paint: { "fill-color": "#b0175b", "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.12, 0.02] } },
    { id: "loc-halo", type: "line", source: "locaties", paint: { "line-color": "#ffffff", "line-width": sel(6, 4.5) } },
    { id: "loc-line", type: "line", source: "locaties", paint: { "line-color": "#b0175b", "line-width": sel(3.4, 2.2) } },
    { id: "stations", type: "circle", source: "stations",
      paint: { "circle-radius": 5, "circle-color": "#ffffff", "circle-stroke-color": "#1b2733", "circle-stroke-width": 2 } },
  );

  function bbox(fc) {
    let w = 180, s = 90, e = -180, n = -90;
    const walk = (c) => (typeof c[0] === "number" ? (w = Math.min(w, c[0]), e = Math.max(e, c[0]),
      s = Math.min(s, c[1]), n = Math.max(n, c[1])) : c.forEach(walk));
    (fc.features || [fc]).forEach((f) => walk(f.geometry.coordinates));
    return [[w, s], [e, n]];
  }
  const HELE = bbox(D.grens);
  const map = new maplibregl.Map({
    container: "map", style: { version: 8, sources, layers }, attributionControl: { compact: false },
    bounds: HELE, fitBoundsOptions: { padding: 24 }, maxZoom: 19, minZoom: 7, dragRotate: false,
    pitchWithRotate: false, fadeDuration: 0, preserveDrawingBuffer: true, locale: {
      "NavigationControl.ZoomIn": "Inzoomen", "NavigationControl.ZoomOut": "Uitzoomen" },
  });
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
  $("#home").addEventListener("click", () => map.fitBounds(HELE, { padding: 24, duration: 700 }));

  // ---------- tabs (met pijltjestoetsen)
  const tabs = $$('[role="tab"]');
  function showTab(btn) {
    tabs.forEach((t) => { const on = t === btn; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on; });
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => showTab(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; showTab(n); n.focus(); }
    });
  });

  // ---------- kaartlagen
  const LAAG_UITLEG = D.laaguitleg || {};
  const laagOpties = [...D.lagen.map((l) => ({ id: l.id, label: l.label })), { id: "geen", label: "Geen kleurlaag" }];
  $("#lagen").innerHTML = laagOpties.map((l) => `<label><input type="radio" name="laag" value="${l.id}"${l.id === "totaal" ? " checked" : ""}>
    <span><span class="t">${esc(l.label)}</span>${LAAG_UITLEG[l.id] ? `<span class="d">${esc(LAAG_UITLEG[l.id])}</span>` : ""}</span></label>`).join("");
  let laag = "totaal";
  function setLaag(id) {
    laag = id;
    D.lagen.forEach((l) => map.setLayoutProperty("laag_" + l.id, "visibility", l.id === id ? "visible" : "none"));
    renderLegend();
  }
  $$('input[name="laag"]').forEach((r) => r.addEventListener("change", (e) => setLaag(e.target.value)));
  $$("#basis button").forEach((b) => b.addEventListener("click", () => {
    $$("#basis button").forEach((x) => x.setAttribute("aria-checked", x === b));
    Object.keys(BASES).forEach((k) => map.setLayoutProperty("base_" + k, "visibility", k === b.dataset.v ? "visible" : "none"));
  }));
  const setBasis = (v) => $(`#basis button[data-v="${v}"]`).click();
  $("#dekking").addEventListener("input", (e) => D.lagen.forEach((l) =>
    map.setPaintProperty("laag_" + l.id, "raster-opacity", e.target.value / 100)));
  $("#toonLoc").addEventListener("change", (e) => {
    const v = e.target.checked ? "visible" : "none";
    ["loc-fill", "loc-halo", "loc-line"].forEach((id) => map.setLayoutProperty(id, "visibility", v));
    renderList();
  });

  // ---------- legenda (past zich aan aan de gekozen laag)
  const UITSL = [["#c9c5be", "Bestaande bebouwing"], ["#e8e6e1", "Water, wegen, bos, natuur, park, sport, bedrijventerrein, buitendijks"],
    ["#dccfd6", "Milieu en veiligheid: geluid, hoogspanning, veehouderij, risicobron"], ["#eeecc8", "Te ver van een bestaande kern"]];
  const smal = window.matchMedia("(max-width: 820px)").matches;
  let legendaDicht = store.get("lz-legenda") ? store.get("lz-legenda") === "dicht" : smal;   // op een telefoon standaard ingeklapt
  function renderLegend() {
    const lbl = (laagOpties.find((l) => l.id === laag) || {}).label || "";
    let body = "";
    if (laag === "uitsluiting") body = `<ul>${UITSL.map(([c, t]) => `<li><i style="background:${c}"></i>${t}</li>`).join("")}</ul>`;
    else if (laag !== "geen") body = `<div class="ramp"></div><div class="scale"><span>0 · ongunstig</span><span>100 · gunstig</span></div>`;
    $("#legend").className = "legend" + (legendaDicht ? " dicht" : "");
    $("#legend").innerHTML = `<button type="button" class="toggle" aria-expanded="${!legendaDicht}">${legendaDicht ? "tonen" : "verbergen"}</button>
      <h3>${laag === "geen" ? "Legenda" : esc(lbl)}</h3>${body}
      <ul style="margin-top:6px"><li><i class="lijn"></i>Top-locatie</li><li><i class="station"></i>Treinstation</li><li><i class="grens"></i>Gemeentegrens</li></ul>`;
    $("#legend .toggle").addEventListener("click", () => { legendaDicht = !legendaDicht; store.set("lz-legenda", legendaDicht ? "dicht" : "open");
      renderLegend(); $("#legend .toggle").focus(); });
  }
  renderLegend();

  // ---------- locaties
  const crit = D.criteria;
  const defaults = Object.fromEntries(crit.map((c) => [c.id, c.gewicht]));
  const W = { ...defaults };
  const byId = {};
  const stabChip = (p) => p.stabiel == null ? "" : p.stabiel >= 80 ? `<span class="chip stabiel">stabiel ${p.stabiel}%</span>`
    : p.stabiel >= 50 ? `<span class="chip matig">stabiel ${p.stabiel}%</span>` : `<span class="chip onzeker">onzeker ${p.stabiel}%</span>`;
  // Exact: vlakscore = som(w * m_k) / som(w), met m_k = gemiddelde van (beperkende factor * score_k). Zet iemand een
  // beperkend criterium op 0, dan vervalt de factor; we rekenen dan zonder factor (p.s).
  const score = (p) => { const tot = crit.reduce((s, c) => s + W[c.id], 0) || 1;
    const v = (D.beperkend || []).every((k) => W[k] > 0) && p.m ? p.m : p.s;
    return 100 * crit.reduce((s, c) => s + W[c.id] * v[c.id], 0) / tot; };
  const eigenWeging = () => crit.some((c) => Math.abs(W[c.id] - defaults[c.id]) > 1e-9);

  // ---------- filters en 'heeft al een plan' (per gemeente onthouden in deze browser)
  const PLAN_KEY = `lz-plan-${D.gemeente}`;
  const eigenPlan = new Set();      // rangen van locaties die in de geladen plankaart liggen
  const verborgen = new Set((() => { try { return JSON.parse(store.get(PLAN_KEY) || "[]"); } catch (e) { return []; } })());
  const F = { naam: "", minha: null, maxha: null, score: 0, crit: "", critmin: 70, stabiel: false };
  const nFilters = () => [F.naam, F.minha != null, F.maxha != null, F.score > 0, F.crit, F.stabiel].filter(Boolean).length;
  const past = (p, sc) => (!F.naam || p.naam.toLowerCase().includes(F.naam)) && (F.minha == null || p.ha >= F.minha)
    && (F.maxha == null || p.ha <= F.maxha) && sc >= F.score && (!F.crit || p.s[F.crit] * 100 >= F.critmin)
    && (!F.stabiel || (p.stabiel ?? 0) >= 80);

  function renderList() {
    const eigen = eigenWeging();
    const ranked = feats.map((f) => ({ p: f.properties, s: eigen ? score(f.properties) : 100 - f.properties.rang }))
      .filter((r) => !verborgen.has(r.p.naam) && !eigenPlan.has(r.p.rang))
      .sort((a, b) => b.s - a.s)
      .filter((r) => past(r.p, eigen ? score(r.p) : r.p.score)).slice(0, N);
    const nf = nFilters();
    $("#leegFilter").hidden = ranked.length > 0 || !nf;
    $("#fcount").hidden = !nf;
    $("#fcount").textContent = nf;
    const nv = feats.filter((f) => verborgen.has(f.properties.naam)).length;
    $("#planNotice").hidden = !nv;
    $("#planTekst").textContent = `${nv} locatie${nv > 1 ? "s" : ""} verborgen als 'heeft al een plan'.`;
    if (eigen) ranked.forEach((r) => (r.s = score(r.p)));
    const zicht = new Set(ranked.map((r) => r.p.rang));
    const filter = ["in", ["get", "rang"], ["literal", [...zicht]]];
    const filt = () => ["loc-fill", "loc-halo", "loc-line"].forEach((id) => map.setFilter(id, filter));
    if (map.isStyleLoaded()) filt(); else map.once("load", filt);
    Object.entries(byId).forEach(([k, o]) => (o.marker.getElement().hidden = !zicht.has(+k) || !$("#toonLoc").checked));
    renderIntro(ranked.map((r) => r.p));
    $("#wegingNotice").hidden = !eigen;
    $("#lijst").innerHTML = ranked.map((r, i) => {
      const d = Math.min(r.p.rang, N + 1) - (i + 1);
      const delta = !eigen || d === 0 ? "" : `<span class="delta ${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"}${Math.abs(d)}</span>`;
      const sc = eigen ? r.s : r.p.score;
      return `<li><button type="button" class="card${r.p.rang === selected ? " actief" : ""}" data-id="${r.p.rang}">
        <span class="nr">${r.p.rang}</span>
        <span><span class="naam">${esc(r.p.naam)}</span>
          <span class="meta">${nl(r.p.ha, 1)} ha · ± ${nl(r.p.woningen)} woningen ${stabChip(r.p)}${r.p.in_aanbouw >= 5 ? ' <span class="chip bouw">in aanbouw</span>' : ""}${r.p.al_plan ? ' <span class="chip plan">plan bekend</span>' : ""}</span>
          <span class="scorebar"><i style="width:${sc}%;background:${kleur(sc / 100)}"></i></span></span>
        <span class="score"><b>${nl(sc)}</b><small>score ${delta}</small></span></button></li>`;
    }).join("");
    $$("#lijst .card").forEach((b) => {
      b.addEventListener("click", () => open(+b.dataset.id, true));
      b.addEventListener("mouseenter", () => setHover(+b.dataset.id));
      b.addEventListener("mouseleave", () => setHover(null));
    });
  }

  // onderbouwing in blokjes: sterk, aandachtspunt, overige opmerkingen
  function motivatieHtml(t) {
    const delen = String(t || "").split(/\s(?=(?:Aandachtspunt:|Groot ten opzichte|Let op))/);
    const soort = (d) => d.startsWith("Sterk:") ? ["plus", "Sterk"] : d.startsWith("Aandachtspunt:") ? ["min", "Aandachtspunt"]
      : d.startsWith("Geen uitgesproken") ? ["neutraal", ""] : ["let", "Let op"];
    return `<ul class="motivatie">${delen.map((d) => { const [k, l] = soort(d);
      const tekst = d.replace(/^(Sterk|Aandachtspunt|Let op in het bestemmingsplan|Let op):\s*/, "");
      return `<li class="${k}">${l ? `<b>${l}</b>` : ""}<span>${esc(tekst.charAt(0).toUpperCase() + tekst.slice(1))}</span></li>`; }).join("")}</ul>`;
  }

  // programmavoorstel: twee gestapelde balken (woningtypen en prijssegmenten) met aantallen
  const TYPEN = [["Appartement", "#1f5f99"], ["Rijwoning", "#3f9a68"], ["Twee-onder-een-kap", "#9cc86b"], ["Vrijstaand", "#f4d27a"]];
  const PRIJS = [["Sociale huur", "#7d1446"], ["Middenhuur / betaalbare koop", "#c8749b"], ["Vrije sector", "#e9c9d8"]];
  function balk(waarden, kleuren) {
    const tot = waarden.reduce((a, b) => a + b, 0) || 1;
    return `<div class="stack">${waarden.map((v, i) => v ? `<i style="width:${100 * v / tot}%;background:${kleuren[i][1]}" title="${kleuren[i][0]}: ${v}"></i>` : "").join("")}</div>
      <ul class="stacklegend">${waarden.map((v, i) => v ? `<li><i style="background:${kleuren[i][1]}"></i>${esc(kleuren[i][0])} <b>${nl(v)}</b></li>` : "").join("")}</ul>`;
  }
  function progHtml(p) {
    const g = p.prog;
    if (!g) return "";
    return `<h2>Programmavoorstel</h2>
      <p class="progkop"><b>${esc(g.milieu)}</b> · ± ${g.dichtheid} woningen per hectare (bruto) · <b>± ${nl(p.woningen)} woningen</b></p>
      <div class="progrij"><span>Woningtypen</span>${balk(g.typen, TYPEN)}</div>
      <div class="progrij"><span>Prijssegment</span>${balk(g.prijs, PRIJS)}</div>
      ${g.levensloop ? `<p class="meta">Waarvan ± ${nl(g.levensloop)} levensloopbestendig (nultredenwoningen).</p>` : ""}
      ${g.fase ? `<p class="notice">Groot voor de kern ernaast: begin met een eerste fase van ± ${nl(g.fase)} woningen voor de lokale behoefte; de rest alleen bij een bovenlokale opgave.</p>` : ""}
      ${g.waarom ? `<p class="meta">Waarom: ${esc(g.waarom)}.</p>` : ""}
      <p class="meta">Indicatie uit de CBS-cijfers van de buurten in de omgeving en de landelijke afspraak (twee derde betaalbaar).
        De regionale woningbehoefte en de woondeal gaan voor.</p>`;
  }

  function detailHtml(p) {
    const rows = crit.map((c) => { const v = p.s[c.id];
      return `<li><div class="row"><span>${esc(c.label)}</span><b>${nl(v * 100)}</b></div>
        <div class="bar"><i style="width:${v * 100}%;background:${kleur(v)}"></i></div>
        <div class="txt">${esc(p.toelichting[c.id])}</div></li>`; }).join("");
    const stab = p.stabiel == null ? "–" : `${p.stabiel}%`;
    return `<button type="button" class="back" id="terug">← Alle locaties</button>
      <div class="dhead"><span class="nr">${p.rang}</span><div><h2>${esc(p.naam)}</h2>
        <div class="sub">${esc(p.landgebruik)} · ${p.percelen >= 0 ? `${p.percelen} kadastrale percelen` : "percelen onbekend"}</div></div></div>
      <div class="dkpis"><div title="Relatieve modelscore 0–100 (geen cijfer of percentage), alleen te vergelijken met andere locaties in deze gemeente"><b>${nl(p.score)}</b><span>score <abbr title="Relatieve modelscore 0–100 (geen cijfer of percentage), alleen te vergelijken met andere locaties in deze gemeente">ⓘ</abbr></span></div><div><b>${nl(p.ha, 1)}</b><span>hectare</span></div>
        <div><b>± ${nl(p.woningen)}</b><span>woningen</span></div><div><b>${stab}</b><span>stabiel</span></div></div>
      <button type="button" class="btn primary rapknop" id="paspoort" title="Eén pagina met alle bronkaarten van deze locatie, om te printen of als PDF te bewaren">Rapport van deze locatie</button>
      ${motivatieHtml(p.onderbouwing)}
      <div class="dactions">
        <button type="button" class="btn outline" id="zoom">Zoom naar locatie</button>
        <button type="button" class="btn outline" id="foto">Bekijk op luchtfoto</button>
        <button type="button" class="btn outline" id="heeftPlan" title="Verberg deze locatie; de volgende schuift op. Wordt in deze browser onthouden.">${verborgen.has(p.naam) ? "Toch tonen" : "Heeft al een plan"}</button>
      </div>
      ${progHtml(p)}
      <h2>Score per criterium</h2><ul class="crit">${rows}</ul>
      <dl class="facts"><dt>Bestemming</dt><dd>${esc(p.bestemming)}</dd>
        ${p.valt_uit ? `<dt>Valt uit zonder</dt><dd>${esc(p.valt_uit)}</dd>` : ""}
        <dt>Stabiel</dt><dd>in ${stab} van ${nl(D.gevoeligheid.runs)} gevarieerde wegingen in de top</dd>
        ${p.archeologie ? `<dt>Archeologie</dt><dd>${esc(p.archeologie)}</dd>` : ""}
        ${p.grondwaarde ? `<dt>Grondkosten</dt><dd>± ${esc(p.grondwaarde)} bij agrarische grondprijs (${esc(D.grondprijs_bron || "Kadaster")}); grond met woonbestemming of verwachtingswaarde is duurder</dd>` : ""}
        <dt>Bodem</dt><dd><a href="https://www.bodemloket.nl/kaart" target="_blank" rel="noopener">Controleer in het Bodemloket</a></dd></dl>`;
  }

  // markering op de kaart; vóór het laden van de kaart (hover over de lijst) niets doen
  const fstate = (id, st) => { try { map.setFeatureState({ source: "locaties", id }, st); } catch (e) { /* kaart laadt nog */ } };
  let selected = null;
  function select(rang) {
    if (selected !== null) fstate(selected, { sel: false });
    selected = rang;
    if (rang !== null) fstate(rang, { sel: true });
    $$("#lijst .card").forEach((b) => b.classList.toggle("actief", +b.dataset.id === rang));
    Object.entries(byId).forEach(([k, o]) => o.marker.getElement().classList.toggle("actief", +k === rang));
  }
  function open(rang, fly) {
    const o = byId[rang];
    if (puntMarker) puntMarker.remove();
    showTab($("#t-locaties"));
    if (fly) map.fitBounds(bbox(o.f), { padding: 90, maxZoom: 15.5, duration: 800 });
    $("#detail").innerHTML = detailHtml(o.f.properties);
    $("#overzicht").hidden = true;
    $("#detail").hidden = false;
    $("#tab-locaties").scrollTop = 0;
    $("#terug").addEventListener("click", close);
    $("#zoom").addEventListener("click", () => map.fitBounds(bbox(o.f), { padding: 90, maxZoom: 16, duration: 700 }));
    $("#foto").addEventListener("click", () => { setBasis("luchtfoto"); $('input[name="laag"][value="geen"]').click();
      map.fitBounds(bbox(o.f), { padding: 90, maxZoom: 16.5, duration: 700 }); });
    $("#paspoort").addEventListener("click", () => paspoort(o));
    $("#heeftPlan").addEventListener("click", () => {
      const k = o.f.properties.naam;
      if (verborgen.has(k)) verborgen.delete(k); else verborgen.add(k);
      store.set(PLAN_KEY, JSON.stringify([...verborgen]));
      close();
      renderList();
    });
    $("#terug").focus({ preventScroll: true });
    select(rang);
  }
  function close() {
    if (puntMarker) puntMarker.remove();
    $("#detail").hidden = true;
    $("#overzicht").hidden = false;
    const r = selected;
    select(null);
    const b = r !== null && $(`#lijst .card[data-id="${r}"]`);
    if (b) b.focus({ preventScroll: false });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#help").open && !$("#detail").hidden && !$("#tab-locaties").hidden) close(); });

  feats.forEach((f) => {
    const p = f.properties;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "badge";
    el.textContent = p.rang;
    el.setAttribute("aria-label", `Locatie ${p.rang}: ${p.naam}`);
    el.addEventListener("click", (ev) => { ev.stopPropagation(); open(p.rang, false); });
    const ll = p.label || bbox(f)[0];
    byId[p.rang] = { f, marker: new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -3] }).setLngLat(ll).addTo(map) };
  });

  map.on("click", "loc-fill", (e) => open(e.features[0].properties.rang, false));
  let hover = null;
  function setHover(id) {
    if (hover !== null) fstate(hover, { hover: false });
    hover = id;
    if (hover !== null) fstate(hover, { hover: true });
  }
  map.on("mousemove", "loc-fill", (e) => { map.getCanvas().style.cursor = "pointer"; setHover(e.features[0].id); });
  map.on("mouseleave", "loc-fill", () => { map.getCanvas().style.cursor = ""; setHover(null); });
  map.on("mouseenter", "stations", () => (map.getCanvas().style.cursor = "help"));
  map.on("mouseleave", "stations", () => (map.getCanvas().style.cursor = ""));
  map.on("click", "stations", (e) => new maplibregl.Popup({ closeButton: false })
    .setLngLat(e.lngLat).setHTML("Station " + esc(e.features[0].properties.naam)).addTo(map));

  // ---------- weging
  const wmax = Math.max(40, Math.ceil(Math.max(...Object.values(defaults)) * 1.5));
  function renderSliders() {
    const tot = crit.reduce((s, c) => s + W[c.id], 0) || 1;
    $("#sliders").innerHTML = crit.map((c) => `<div class="slider"><div class="row"><label for="w_${c.id}">${esc(c.label)}</label>
      <output id="o_${c.id}">${nl(100 * W[c.id] / tot)}%</output></div>
      <input type="range" id="w_${c.id}" min="0" max="${wmax}" step="any" value="${W[c.id]}" aria-describedby="o_${c.id}"></div>`).join("");
    crit.forEach((c) => $("#w_" + c.id).addEventListener("input", (e) => {
      W[c.id] = +e.target.value;
      const t = crit.reduce((s, k) => s + W[k.id], 0) || 1;
      crit.forEach((k) => ($("#o_" + k.id).textContent = `${nl(100 * W[k.id] / t)}%`));
      renderList();
    }));
  }
  const reset = () => { Object.assign(W, defaults); renderSliders(); renderList(); };
  $("#reset").addEventListener("click", reset);
  $("#resetNotice").addEventListener("click", reset);

  // ---------- over
  $("#criteriaUitleg").innerHTML = crit.map((c) => `<dt>${esc(c.label)} <span class="meta">· ${nl(100 * c.gewicht / crit.reduce((s, k) => s + k.gewicht, 0))}%</span></dt>
    <dd>${esc(c.uitleg || "")}${c.bron ? ` <i>Bron: ${esc(c.bron)}.</i>` : ""}</dd>`).join("");
  $("#bronnen").innerHTML = D.bronnen.map((b) => `<li>${esc(b)}</li>`).join("");
  $("#gemaakt").textContent = `Gemaakt op ${D.datum || "–"} met locatiezoeker. Drempel voor een locatie: score ${nl(D.drempel)} of hoger.`;

  // ---------- teksten die van de instellingen afhangen
  $$(".js-cel").forEach((el) => (el.textContent = `${nl(D.celgrootte || 25)} × ${nl(D.celgrootte || 25)} m`));
  $$(".js-runs").forEach((el) => (el.textContent = nl(D.gevoeligheid.runs || 0)));
  const beperkNamen = (D.beperkend || []).map((k) => (crit.find((c) => c.id === k)?.label || k).split(" (")[0].toLowerCase());
  $("#somUitleg").textContent = beperkNamen.length
    ? `de gewogen som, verminderd als een plek slecht scoort op ${beperkNamen.join(", ")}, is de totaalscore`
    : "de gewogen som is de totaalscore";

  // ---------- uitleg: eerste bezoek automatisch tonen
  const help = $("#help");
  $("#helpBtn").addEventListener("click", () => help.showModal());
  if (!store.get("lz-uitleg-gezien") && typeof help.showModal === "function") {
    help.showModal();
    store.set("lz-uitleg-gezien", "1");
  }


  // ---------- puntrapport: klik op een willekeurige plek
  // WGS84 → RD New (benadering Schreutelkamp & Strang van Hees, nauwkeurig tot ~1 m)
  function toRD(lon, lat) {
    const dF = 0.36 * (lat - 52.15517440), dL = 0.36 * (lon - 5.38720621);
    const R = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705],
      [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
    const S = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788],
      [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
    const sum = (T) => T.reduce((s, [p, q, c]) => s + c * dF ** p * dL ** q, 0);
    return [155000 + sum(R), 463000 + sum(S)];
  }
  let P = null;                                // uitgepakte rasters
  async function unpack() {
    if (P) return P;
    const src = window.LZ_PUNT;
    if (!src) throw new Error("puntgegevens ontbreken");
    const out = {};
    await Promise.all(Object.entries(src.lagen).map(async ([k, [type, b64]]) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();
      if (type === "d16") {                    // verschil per rij, eenheid 10 m → meters
        const d = new Int16Array(buf), a = new Uint16Array(d.length);
        for (let r0 = 0; r0 < src.h; r0++) { let acc = 0; const o = r0 * src.w;
          for (let c0 = 0; c0 < src.w; c0++) { acc += d[o + c0]; a[o + c0] = acc >= 6553 ? 65535 : acc * 10; } }
        out[k] = a;
      } else out[k] = type === "u16" ? new Uint16Array(buf) : new Uint8Array(buf);
    }));
    const tot = out.totaal, ex = out.uitsluiting;
    const vals = [];
    for (let i = 0; i < tot.length; i++) if (tot[i] !== 255 && ex[i] === 0) vals.push(tot[i]);
    vals.sort((a, b) => a - b);
    P = { ...src, v: out, verdeling: vals };
    return P;
  }
  const km = (m) => m >= 65000 ? "meer dan 65 km" : m >= 1000 ? `${nl(m / 1000, 1)} km` : `${nl(Math.round(m / 10) * 10)} m`;
  const GES = { 0: "0, zeer goed", 2: "1, goed", 4: "2, redelijk", 6: "3a, vrij matig", 7: "3b, vrij matig tot matig",
    8: "4, matig", 10: "5, zeer matig", 12: "6, onvoldoende", 14: "7, ruim onvoldoende", 16: "8, zeer onvoldoende" };
  function waarden(v, i) {
    const g = (k) => (v[k] ? v[k][i] : undefined);
    const ov = { 0: "buiten overstromingsgebied", 1: "achter een primaire waterkering (beschermd)", 2: "buitendijks (onbeschermd)" };
    const ges = g("ges_geur");
    return {
      geluid: `${g("lden")} dB Lden`,
      natura2000: `${km(g("d_natura2000"))} tot Natura 2000`,
      overstroming: ov[g("overstroming")] || "onbekend",
      wateroverlast: `${nl((g("rel_hoogte") - 100) / 10, 1)} m t.o.v. de omgeving`,
      ov: `station op ${km(g("d_station"))}, bushalte op ${km(g("d_bushalte"))}`,
      voorzieningen: `supermarkt ${km(g("d_supermarkt"))}, basisschool ${km(g("d_basisschool"))}, huisarts ${km(g("d_huisarts"))}`,
      aansluiting: `${km(g("d_kern"))} van een kern` + (g("kern_woonpanden") && g("kern_woonpanden") < 65535 ? ` (± ${nl(g("kern_woonpanden"))} woonpanden)` : ""),
      geur: ges === undefined || ges === 99 ? `dichtstbijzijnde veehouderij op ${km(g("d_veehouderij") ?? 65535)}`
        : `geurkwaliteit GES ${GES[ges] ?? nl(ges / 2, 1)}; veehouderij op ${km(g("d_veehouderij") ?? 65535)}`,
      lucht: `NO2 ${nl(g("no2") / 2, 1)} µg/m³ (WHO-advies 10)`,
      veiligheid: "afstand tot risicobronnen uit het REV",
      archeologie: { 1: "zeer lage trefkans", 2: "lage trefkans", 3: "middelhoge trefkans", 4: "hoge trefkans",
        5: "lage trefkans (onder water)", 6: "middelhoge trefkans (onder water)", 7: "hoge trefkans (onder water)", 8: "water" }[g("archeologie")] || "",
    };
  }
  function haversine(a, b) {
    const r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }
  let puntMarker = null, laatstePunt = null;
  async function openPunt(ll) {
    const [x, y] = toRD(ll.lng, ll.lat);
    let p;
    try { p = await unpack(); } catch (err) { return; }
    const c = Math.floor((x - p.x0) / p.res), r = Math.floor((p.y1 - y) / p.res);
    if (c < 0 || r < 0 || c >= p.w || r >= p.h || p.v.totaal[r * p.w + c] === 255) {
      $("#detail").innerHTML = `<button type="button" class="back" id="terug">← Alle locaties</button>
        <h2 class="ptitel">Buiten de gemeente</h2><p class="hint">Klik op een plek binnen de gemeentegrens voor een puntrapport.</p>`;
      toonDetail(); return;
    }
    const i = r * p.w + c, v = p.v;
    const ex = v.uitsluiting[i], tot = v.totaal[i];
    const redenen = Object.entries(p.redenen).filter(([b]) => ex & +b).map(([, t]) => t);
    const pct = ex ? null : Math.round(100 * p.verdeling.filter((q) => q <= tot).length / Math.max(1, p.verdeling.length));
    const w = waarden(v, i);
    const dicht = feats.map((f) => ({ p: f.properties, d: haversine([ll.lng, ll.lat], f.properties.label) }))
      .sort((a, b) => a.d - b.d)[0];
    const rows = crit.map((k) => { const s = v["s_" + k.id][i] / 100;
      return `<li><div class="row"><span>${esc(k.label)}</span><b>${ex && false ? "–" : nl(s * 100)}</b></div>
        <div class="bar"><i style="width:${s * 100}%;background:${kleur(s)}"></i></div><div class="txt">${esc(w[k.id])}</div></li>`; }).join("");
    const status = ex
      ? `<div class="pstatus uit"><b>Uitgesloten voor woningbouw</b><span>${esc(redenen.join(" · "))}</span></div>`
      : `<div class="pstatus ok"><b>Totaalscore ${nl(tot)}</b><span>beter dan ${pct}% van de geschikte grond in ${esc(D.gemeente)}${tot >= D.drempel ? " · boven de drempel voor een top-locatie" : ""}</span></div>`;
    laatstePunt = { x, y, ll, tot, ex, redenen, pct, rows: crit.map((k) => [k.label, v["s_" + k.id][i], w[k.id]]), dicht, archeo: w.archeologie };
    $("#detail").innerHTML = `<button type="button" class="back" id="terug">← Alle locaties</button>
      <div class="dhead"><span class="pin" aria-hidden="true"></span><div><h2 id="ptitel">Gekozen punt</h2>
      <div class="sub" id="padres">Adres opzoeken…</div><div class="sub">RD ${nl(x)}, ${nl(y)} · ${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}</div></div></div>
      ${status}
      <div class="dactions"><button type="button" class="btn primary" id="prapport">Puntrapport (afdrukken / PDF)</button>
        <button type="button" class="btn outline" id="pfoto">Bekijk op luchtfoto</button></div>
      ${dicht ? `<p class="meta">Dichtstbijzijnde top-locatie: <button type="button" class="link" id="pnaar">${dicht.p.rang}. ${esc(dicht.p.naam)}</button> op ${km(dicht.d)}.</p>` : ""}
      <h2>Score per criterium${ex ? " (ter informatie)" : ""}</h2><ul class="crit">${rows}</ul>
      ${w.archeologie ? `<dl class="facts"><dt>Archeologie</dt><dd>${esc(w.archeologie)} (RCE, IKAW)</dd>
        <dt>Bodem</dt><dd><a href="https://www.bodemloket.nl/kaart" target="_blank" rel="noopener">Bekijk in het Bodemloket</a></dd></dl>` : ""}
      <p class="meta">Waarden gelden voor een rastercel van ${nl(p.res)} × ${nl(p.res)} m. Indicatief; geen planologisch besluit.</p>`;
    toonDetail();
    select(null);
    if (!puntMarker) { const el = document.createElement("div"); el.className = "ppin"; puntMarker = new maplibregl.Marker({ element: el, anchor: "bottom" }); }
    puntMarker.setLngLat(ll).addTo(map);
    $("#prapport").addEventListener("click", puntRapport);
    $("#pfoto").addEventListener("click", () => { setBasis("luchtfoto"); $('input[name="laag"][value="geen"]').click();
      map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 16.5), duration: 700 }); });
    if (dicht) $("#pnaar").addEventListener("click", () => open(dicht.p.rang, true));
    // adres via de PDOK Locatieserver (alleen de coördinaat wordt verstuurd)
    fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/reverse?lat=${ll.lat.toFixed(6)}&lon=${ll.lng.toFixed(6)}&rows=1&type=adres&distance=250`)
      .then((r) => r.json()).then((j) => { const d = j.response?.docs?.[0];
        const t = d ? `${d.weergavenaam} (${nl(d.afstand ?? 0)} m)` : "Geen adres binnen 250 m";
        if (laatstePunt && laatstePunt.ll === ll) { laatstePunt.adres = t; const el = $("#padres"); if (el) el.textContent = t; } })
      .catch(() => { const el = $("#padres"); if (el) el.textContent = "Adres niet beschikbaar (offline)"; });
  }
  function toonDetail() {
    showTab($("#t-locaties"));
    $("#overzicht").hidden = true;
    $("#detail").hidden = false;
    $("#tab-locaties").scrollTop = 0;
    $("#terug").addEventListener("click", close);
    $("#terug").focus({ preventScroll: true });
  }
  // eigen paneel voor het paspoort: waarom grond rond de locatie afvalt (uit het raster van deze gemeente)
  const UITKLEUR = { 1: "#b4b4b4", 2: "#64b5f6", 4: "#6f757c", 8: "#66bb6a", 16: "#ce93d8", 32: "#1b5e20", 64: "#1e88e5",
    128: "#7e57c2", 256: "#ffb300", 512: "#a5d6a7", 1024: "#a1887f", 2048: "#e53935", 4096: "#90a4ae", 8192: "#8d6e63",
    16384: "#d7d7d7", 32768: "#ff8a65" };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  async function waarom({ dicht, N, paneel }) {
    const Q = await unpack();
    const out = [];
    // uitsluitingen (eigen analyse): per cel de eerste reden, in de volgorde van het rapport
    const c0 = Math.max(0, Math.floor((dicht.bx0 - Q.x0) / Q.res)), c1 = Math.min(Q.w - 1, Math.ceil((dicht.bx0 + 2 * dicht.half - Q.x0) / Q.res));
    const r0 = Math.max(0, Math.floor((Q.y1 - dicht.by1) / Q.res)), r1 = Math.min(Q.h - 1, Math.ceil((Q.y1 - dicht.by1 + 2 * dicht.half) / Q.res));
    const ex = Q.v.uitsluiting, tot = Q.v.totaal, volg = Object.keys(Q.redenen).map(Number), gezien = new Set();
    const cw = c1 - c0 + 1, ch = r1 - r0 + 1, klein = document.createElement("canvas"); klein.width = cw; klein.height = ch;
    const kg = klein.getContext("2d"), id = kg.createImageData(cw, ch);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * Q.w + c, b = ex[i]; if (tot[i] === 255 || !b) continue;
      const x = volg.find((v) => b & v); gezien.add(x);
      const [R_, G_, B_] = hex(UITKLEUR[x] || "#999999"), j = ((r - r0) * cw + (c - c0)) * 4;
      id.data[j] = R_; id.data[j + 1] = G_; id.data[j + 2] = B_; id.data[j + 3] = 190;
    }
    kg.putImageData(id, 0, 0);
    const cv = document.createElement("canvas"); cv.width = cv.height = N;
    const g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
    g.drawImage(klein, (Q.x0 + c0 * Q.res - dicht.bx0) * dicht.sc, (dicht.by1 - (Q.y1 - r0 * Q.res)) * dicht.sc, cw * Q.res * dicht.sc, ch * Q.res * dicht.sc);
    out.push(paneel(dicht, "Waarom grond afvalt", "eigen analyse uit de bronnen hieronder", "",
      `<img class=pp-laag src="${cv.toDataURL("image/png")}" alt="">`,
      `<ul class=pp-leg>${volg.filter((x) => gezien.has(x)).map((x) => `<li><i style="background:${UITKLEUR[x] || "#999"}"></i>${esc(Q.redenen[x])}</li>`).join("")}</ul>`));
    return out;
  }
  function paspoort(o) { Paspoort.openen(o.f.properties.rang); }
  function paspoortTonen(o) {
    const d = document.createElement("div");
    d.innerHTML = detailHtml(o.f.properties);
    d.querySelectorAll(".back, .dactions, .rapknop").forEach((e) => e.remove());
    Paspoort.tonen({ p: o.f.properties, geom: o.f.geometry, gemeente: D.gemeente, inhoud: d.innerHTML, datum: D.datum,
      bronnen: D.bronnen.map((b) => b.split(":")[0]).join(", "), disclaimer: D.disclaimer,
      css: new URL("app.css", location.href).href, extra: waarom });
  }
  function puntRapport() {
    const q = laatstePunt;
    if (!q) return;
    let img = "";
    try { img = map.getCanvas().toDataURL("image/jpeg", 0.85); } catch (e) { /* kaartbeeld niet beschikbaar */ }
    const rij = q.rows.map(([l, s, t]) => `<tr><td>${esc(l)}</td><td class=n>${s}</td><td><span class=b style="width:${s}%"></span></td><td>${esc(t)}</td></tr>`).join("");
    const html = `<!doctype html><html lang=nl><head><meta charset=utf-8><title>Puntrapport ${esc(D.gemeente)} RD ${Math.round(q.x)}, ${Math.round(q.y)}</title>
      <style>body{font:14px/1.5 "Fira Sans",system-ui,sans-serif;color:#1b2733;max-width:820px;margin:0 auto;padding:0 20px 40px}
      .top{background:#12395e;color:#fff;padding:12px 20px;margin:0 -20px 20px;display:flex;justify-content:space-between}
      h1{color:#12395e;font-size:24px;margin:0 0 4px} .meta{color:#56636f;font-size:12.5px}
      .st{border-left:5px solid ${q.ex ? "#c07a12" : "#2f7a4f"};background:#f4f6f8;padding:10px 14px;margin:14px 0;border-radius:4px}
      img{width:100%;border:1px solid #d8dfe6;margin:8px 0} table{border-collapse:collapse;width:100%;font-size:13px}
      td,th{border-bottom:1px solid #d8dfe6;padding:6px;text-align:left;vertical-align:top} td.n{text-align:right}
      .pp-print{float:right;margin:0 0 10px 12px;font:600 13px "Fira Sans",system-ui,sans-serif;background:#12395e;color:#fff;border:0;border-radius:4px;padding:8px 14px;cursor:pointer} @media print{.pp-print{display:none}}
      .b{display:inline-block;height:7px;background:#3f9a68;border-radius:3px} @page{size:A4;margin:14mm}
      @media print{.top{background:#fff;color:#1b2733;border-bottom:2px solid #12395e}}</style></head><body>
      <div class=top><b>Locatiezoeker woningbouw</b><span>Puntrapport · ${esc(D.gemeente)} · ${new Date().toLocaleDateString("nl-NL")}</span></div>
      <button onclick="print()" class=pp-print>Afdrukken of opslaan als PDF</button>
      <h1>${esc(q.adres || "Gekozen punt")}</h1>
      <div class=meta>RD ${nl(q.x)}, ${nl(q.y)} · WGS84 ${q.ll.lat.toFixed(5)}, ${q.ll.lng.toFixed(5)}</div>
      <div class=st>${q.ex ? `<b>Uitgesloten voor woningbouw</b><br>${esc(q.redenen.join(" · "))}`
        : `<b>Totaalscore ${q.tot}</b> van 100 · beter dan ${q.pct}% van de geschikte grond in ${esc(D.gemeente)}`}</div>
      ${img ? `<img src="${img}" alt="Kaartuitsnede rond het punt">` : ""}
      ${q.dicht ? `<p>Dichtstbijzijnde top-locatie: <b>${q.dicht.p.rang}. ${esc(q.dicht.p.naam)}</b> op ${km(q.dicht.d)} (score ${nl(q.dicht.p.score)}).</p>` : ""}
      <h2>Score per criterium</h2><table><tr><th>Criterium</th><th>Score</th><th></th><th>Waarde</th></tr>${rij}</table>
      ${q.archeo ? `<p><b>Archeologie:</b> ${esc(q.archeo)} (RCE, IKAW).</p>` : ""}
      <p class=meta>Scores 0–100 per rastercel van ${nl(P.res)} × ${nl(P.res)} m, volgens de weging van de quickscan van ${esc(D.datum || "")}.
      Bronnen: ${esc(D.bronnen.map((b) => b.split(":")[0]).join(", "))}.</p>
      <p class=meta><b>Disclaimer.</b> ${esc(D.disclaimer || "Indicatieve verkenning, geen planologisch besluit.")}</p>
      </body></html>`;
    const w = window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank");
    if (!w) alert("Sta pop-ups toe om het puntrapport te openen.");
  }
  map.on("click", (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: ["loc-fill", "stations"] }).length) return;
    openPunt(e.lngLat);
  });

  // ---------- aantal locaties
  const inp = $("#aantal");
  inp.max = feats.length;
  $("#aantalMax").textContent = `van max. ${feats.length}`;
  function setN(v) {
    N = Math.max(1, Math.min(feats.length, Math.round(+v) || 1));
    inp.value = N;
    $("#minder").disabled = N <= 1;
    $("#meer").disabled = N >= feats.length;
    renderList();
  }
  inp.addEventListener("change", () => setN(inp.value));
  $("#minder").addEventListener("click", () => setN(N - 1));
  $("#meer").addEventListener("click", () => setN(N + 1));
  if (!feats.length) $(".aantal").hidden = true;

  // ---------- filters
  crit.forEach((c) => $("#f-crit").insertAdjacentHTML("beforeend", `<option value="${c.id}">${esc(c.label.split(" (")[0])}</option>`));
  const num = (v) => (v === "" || v == null ? null : +v);
  const leesF = () => {
    F.naam = $("#f-naam").value.trim().toLowerCase(); F.minha = num($("#f-minha").value);
    F.maxha = num($("#f-maxha").value); F.score = +$("#f-score").value; F.crit = $("#f-crit").value;
    F.critmin = +$("#f-critmin").value; F.stabiel = $("#f-stabiel").checked; $("#f-scorev").textContent = F.score;
    renderList();
  };
  ["f-naam", "f-minha", "f-maxha", "f-score", "f-crit", "f-critmin", "f-stabiel"].forEach((id) => $("#" + id).addEventListener("input", leesF));
  $("#f-reset").addEventListener("click", () => {
    ["f-naam", "f-minha", "f-maxha", "f-crit"].forEach((id) => ($("#" + id).value = ""));
    $("#f-score").value = 0; $("#f-critmin").value = 70; $("#f-stabiel").checked = false; leesF();
  });
  $("#planHerstel").addEventListener("click", () => { verborgen.clear(); store.set(PLAN_KEY, "[]"); renderList(); });

  // ---------- weggelaten omdat er al een plan is
  const AFG = D.afgevallen_plan || [];
  if (AFG.length) {
    $("#afgevallen").hidden = false;
    $("#afgN").textContent = AFG.length;
    $("#afgLijst").innerHTML = AFG.map((t, i) => `<li><button type="button" data-i="${i}"><span class="naam">${esc(t.naam)}</span>
      <span class="meta">score ${nl(t.score)} · ${nl(t.ha, 1)} ha · ${esc(t.reden)}</span></button></li>`).join("");
    $$("#afgLijst button").forEach((b) => b.addEventListener("click", () => {
      const t = AFG[+b.dataset.i];
      map.flyTo({ center: t.xy, zoom: 15, duration: 800 });
    }));
  }

  // ---------- eigen plankaart (GeoJSON, RD of WGS84): locaties die er voor > 1/3 in liggen verbergen
  function vanRD(x, y) {                       // inverse van toRD met een paar Newton-stappen
    let lon = 5.38720621, lat = 52.1551744;
    for (let k = 0; k < 6; k++) {
      const [a, b] = toRD(lon, lat), [a1] = toRD(lon + 1e-4, lat), [, b2] = toRD(lon, lat + 1e-4);
      const [a2] = toRD(lon, lat + 1e-4), [, b1] = toRD(lon + 1e-4, lat);
      const j11 = (a1 - a) / 1e-4, j12 = (a2 - a) / 1e-4, j21 = (b1 - b) / 1e-4, j22 = (b2 - b) / 1e-4, det = j11 * j22 - j12 * j21;
      lon += (j22 * (x - a) - j12 * (y - b)) / det; lat += (j11 * (y - b) - j21 * (x - a)) / det;
    }
    return [lon, lat];
  }
  const ringen = (g) => g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  function binnen(pt, poly) {                  // even-odd regel over alle ringen (gaten tellen mee)
    let inn = false;
    for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inn = !inn;
    }
    return inn;
  }
  function steekproef(f) {                     // ± 150 punten verspreid over de locatie
    const polys = ringen(f.geometry), [[w, s], [e, n]] = bbox(f), pts = [];
    for (let i = 0; i < 15; i++) for (let j = 0; j < 15; j++) {
      const p = [w + (e - w) * (i + 0.5) / 15, s + (n - s) * (j + 0.5) / 15];
      if (polys.some((pl) => binnen(p, pl))) pts.push(p);
    }
    return pts;
  }
  function laadPlan(tekst, naam) {
    let gj;
    try { gj = JSON.parse(tekst); } catch (e) { alert("Dit is geen geldig GeoJSON-bestand."); return; }
    const fs = (gj.type === "FeatureCollection" ? gj.features : gj.type === "Feature" ? [gj] : [{ geometry: gj }])
      .filter((f) => f && f.geometry && ringen(f.geometry).length);
    if (!fs.length) { alert("Geen vlakken (Polygon of MultiPolygon) gevonden in dit bestand."); return; }
    const eerste = ringen(fs[0].geometry)[0][0][0];
    const rd = Math.abs(eerste[0]) > 1000;      // RD-coördinaten zijn meters, WGS84 graden
    const polys = fs.flatMap((f) => ringen(f.geometry)).map((pl) => rd ? pl.map((r) => r.map(([x, y]) => vanRD(x, y))) : pl);
    eigenPlan.clear();
    feats.forEach((f) => {
      const pts = steekproef(f);
      const inn = pts.filter((p) => polys.some((pl) => binnen(p, pl))).length;
      if (pts.length && inn / pts.length > 1 / 3) eigenPlan.add(f.properties.rang);
    });
    const fc = { type: "FeatureCollection", features: polys.map((pl) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: pl } })) };
    const toon = () => {
      if (map.getSource("eigenplan")) map.getSource("eigenplan").setData(fc);
      else {
        map.addSource("eigenplan", { type: "geojson", data: fc });
        map.addLayer({ id: "eigenplan-fill", type: "fill", source: "eigenplan", paint: { "fill-color": "#7d1446", "fill-opacity": 0.12 } });
        map.addLayer({ id: "eigenplan-line", type: "line", source: "eigenplan", paint: { "line-color": "#7d1446", "line-width": 1.5, "line-dasharray": [3, 2] } });
      }
    };
    if (map.isStyleLoaded()) toon(); else map.once("load", toon);
    $("#eigenPlanNotice").hidden = false;
    $("#eigenPlanTekst").textContent = `Plankaart ${naam}: ${polys.length} plangebied${polys.length === 1 ? "" : "en"}, ` +
      `${eigenPlan.size} locatie${eigenPlan.size === 1 ? "" : "s"} verborgen.`;
    try { localStorage.setItem(`lz-plankaart-${D.gemeente}`, JSON.stringify({ naam, tekst })); } catch (e) { /* te groot of privé-venster */ }
    renderList();
  }
  const leesBestand = (file) => { if (!file) return; const r = new FileReader(); r.onload = () => laadPlan(r.result, file.name); r.readAsText(file); };
  $("#planBestand").addEventListener("change", (e) => leesBestand(e.target.files[0]));
  const wrap = $("#mapwrap");
  wrap.addEventListener("dragover", (e) => { e.preventDefault(); wrap.classList.add("slepen"); });
  wrap.addEventListener("dragleave", () => wrap.classList.remove("slepen"));
  wrap.addEventListener("drop", (e) => { e.preventDefault(); wrap.classList.remove("slepen"); leesBestand(e.dataTransfer.files[0]); });
  $("#eigenPlanWeg").addEventListener("click", () => {
    eigenPlan.clear();
    if (map.getSource("eigenplan")) map.getSource("eigenplan").setData({ type: "FeatureCollection", features: [] });
    $("#eigenPlanNotice").hidden = true;
    $("#planBestand").value = "";
    try { localStorage.removeItem(`lz-plankaart-${D.gemeente}`); } catch (e) { /* */ }
    renderList();
  });
  try { const b = JSON.parse(localStorage.getItem(`lz-plankaart-${D.gemeente}`) || "null"); if (b) laadPlan(b.tekst, b.naam); } catch (e) { /* */ }

  renderSliders();
  setN(N);
  // vanaf de landelijke pagina: ?loc=3 opent locatie 3 direct
  const vanNL = Number(new URLSearchParams(location.search).get("loc"));
  if (vanNL && byId[vanNL]) {
    if (vanNL > N) setN(vanNL);
    const ga = () => open(vanNL, true);
    if (map.isStyleLoaded()) ga(); else map.once("load", ga);   // loaded() is ook onwaar zolang tegels laden
  }
  // ?rapport=3: deze pagina is het locatiepaspoort van locatie 3
  const rap = Number(Paspoort.vraag());
  if (rap && byId[rap]) {
    try { map.remove(); } catch (e) { /* kaart niet nodig */ }
    Paspoort.laden();
    const start = () => paspoortTonen(byId[rap]);       // punt.js (raster voor 'waarom grond afvalt') laadt uitgesteld
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }
})();
