# Locatiezoeker woningbouw

**Where should a Dutch municipality build new homes?** Locatiezoeker answers that for every municipality in the
Netherlands, using only free, open government data. It ranks candidate sites, draws their exact boundaries along
cadastral parcels, and produces a report per site with the official source maps.

### [→ Open the live demo](https://merlijn-del.github.io/locatiezoeker/)

National map of all 342 municipalities, plus the full site maps and reports for Ede, 's-Hertogenbosch and Amersfoort.
Try **[a site report](https://merlijn-del.github.io/locatiezoeker/ede/web/index.html?rapport=1)** directly.

![National priority map](docs/img/landelijk.png)

## Highlights

- **Nationwide, fully automated.** One command per municipality; all 342 municipalities processed. More than 20 open
  sources are fetched and combined: PDOK (BAG, BRK, BRT/TOP10NL, AHN, Natura 2000, flood risk), RIVM noise and air
  quality, BRO soil and groundwater, RCE heritage and archaeology, CBS neighbourhood statistics and population
  forecasts, ProRail and OpenStreetMap.
- **Exact site boundaries.** Suitability is computed on a 25 m raster, but the final boundary follows cadastral
  parcels (BRK) and has the real footprint of roads, water, buildings with their yards, railways and Natura 2000 cut
  out. Hectares and housing numbers are net.
- **Validated against real plans.** Compared with the actual housing plans of the provinces of Noord-Holland and
  Utrecht: 56 % of real expansion plans fall in the model's best 25 %, and 94 % of planned land is not excluded by
  the model. Remaining differences are explained (mostly inner-city infill, which a greenfield model does not target).
- **Defensible per site.** Every site gets a plain-language rationale, points of attention (zoning, archaeology,
  heritage, peat, groundwater, nitrogen), a first housing programme (density, housing types, price segments from CBS
  data) and a printable report with the official maps of RIVM, RVO, Rijkswaterstaat and RCE, each with its own
  legend and the measured value at the site.
- **Robust ranking.** A Monte Carlo sensitivity analysis (2,000 weightings) shows per site how certain its place in
  the top is. A national priority combines comparable suitability, housing demand (CBS/PBL forecast) and size.

| | |
|---|---|
| ![Site boundary along parcels and road edges](docs/img/gemeentekaart.png) | ![Site report with official source maps](docs/img/paspoort.png) |
| Exact boundary: along parcels, with buildings and yards cut out | Site report: official RIVM noise and NO₂ maps with legend and measured value |

## How it works

1. **Fetch** open data for the municipality and its surroundings (OGC API, WFS, WCS, Overpass).
2. **Exclude** land that cannot be built on by law or by nature: noise limits, Natura 2000, external safety zones,
   dike zones, flood risk, existing buildings, infrastructure, protected nature.
3. **Score** the rest on ten weighted criteria (noise, nitrogen distance, flooding, water and soil, public transport,
   amenities, connection to existing built-up area, odour, air quality, safety), with a limiting factor so a strong
   score on one criterion cannot hide a poor one. Distances are measured over the real walking and cycling network.
4. **Select** coherent sites, check zoning and existing plans, draw exact boundaries and write the rationale.
5. **Publish** a static web map (no server), a printable A3 map, a report and an Excel export.

**Stack:** Python (GeoPandas, Rasterio, Shapely, SciPy, pyosmium), PDOK OGC API / WFS / WCS, MapLibre GL JS.
Tested with pytest.

## About this repository

This repository contains the **live demo** only. The analysis engine is private.
Interested in a demo for your municipality, region or company, or in the code? Get in touch via
[GitHub](https://github.com/Merlijn-del).

---

## Nederlands

**Waar kan een gemeente het best nieuwe woningen bouwen?** Locatiezoeker zoekt dat uit voor elke Nederlandse gemeente,
met alleen open overheidsdata: een gerangschikte lijst kansrijke locaties met exacte grenzen langs kadastrale
percelen, onderbouwing per locatie en een rapport met de officiële bronkaarten.

- Alle 342 gemeenten, ruim 20 open bronnen, volledig automatisch.
- Exacte grenzen: wegen, water en gebouwen met erf eruit gesneden; netto hectares en woningen.
- Getoetst aan echte plannen in Noord-Holland en Utrecht: 56 % van de uitbreidingsplannen valt in de beste 25 %.
- Rapport per locatie met de kaarten van RIVM, RVO, Rijkswaterstaat en RCE.

**[Bekijk de live demo](https://merlijn-del.github.io/locatiezoeker/)**. Deze repository bevat alleen de demo; de
rekenmotor is niet openbaar. Interesse in een verkenning voor uw gemeente of organisatie? Neem contact op via
[GitHub](https://github.com/Merlijn-del).

*Indicatieve verkenning op open data; geen planologisch besluit of advies. Kaartgegevens: PDOK, Kadaster, RIVM, RVO,
Rijkswaterstaat, RCE, CBS, BRO, ProRail en © OpenStreetMap-bijdragers.*
