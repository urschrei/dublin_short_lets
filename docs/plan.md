# Plan

Track, map, and republish planning applications for short-term letting in
Dublin, against the restricted areas defined by the Short-Term Letting and
Tourism Act 2026. Modelled on
[derelict_sites_register](https://github.com/urschrei/derelict_sites_register):
standard-library fetch scripts on a daily GitHub Actions schedule,
deterministic data files committed only when they change, and a static
MapLibre + D3 site served from GitHub Pages with no build step.

## Scope

The four Dublin local authorities (Dublin City, Dun Laoghaire-Rathdown,
Fingal, South Dublin). National coverage is a later option: NPAD is
national, and the selection is by envelope, so widening it is a config
change plus a larger daily scan.

## Legal geography

The restricted areas are the "relevant built up areas" of s.83A(7) of the
Planning and Development Act 2024, inserted by s.47 of the 2026 Act
(s.48 inserts the same into the 2000 Act as s.32M): built up areas marked
on "CSO Urban Areas National Statistical Boundaries - 2022 - Ungeneralised",
published by Tailte Eireann on 16 June 2023, with a population of 20,000
or more per the table in that section. 25 areas are listed nationally.
Within the four Dublin authorities that means Dublin city and suburbs,
Swords, Balbriggan, and the part of Bray in Dun Laoghaire-Rathdown.

What the restriction means in practice:

- Inside a restricted area, short-term letting of a home that is not the
  host's principal residence needs permission, and the National Planning
  Statement for Short-Term Letting (Nov 2026) sets a general presumption
  against it. Retention applications here are regularisation attempts,
  mostly refused.
- Outside a restricted area, s.83A gives existing unauthorised short lets
  a 24-month window, 23 October 2026 to 22 October 2028, to apply for
  permission. This is where volumes are expected to rise; in Dublin, rural
  Fingal and South Dublin and towns such as Malahide, Skerries, and Rush,
  which are urban areas but not restricted.

So the primary dimension of every view is inside versus outside.

`fetch_boundaries.py` checks the boundary layer's `dataLastEditDate`
(2023-06-12) on every run and fails if the boundaries have been edited
since the cited edition.

## Data sources

| Source | Use | Licence |
|---|---|---|
| NPAD, Department of Housing (`IrishPlanningApplications` feature service) | applications | CC BY 4.0 |
| CSO Urban Areas 2022 Ungeneralised, Tailte Eireann / CSO | restricted areas | CC BY 4.0 |
| An Coimisiun Pleanala cases (`Cases_2016_Onwards`) | appeal polygons and links (phase 3) | CC BY 4.0 |

NPAD times out (HTTP 504) on unindexed attribute filters, including
LIKE over descriptions and equality on the planning authority. Envelope
and object-id queries are fast, so the fetch lists every object id in the
Dublin envelope (about 127,000), reads descriptions in id batches, and
classifies locally. This also lets the classifier use regular expressions
rather than SQL LIKE.

## Phases

### Phase 1: pipeline (this branch)

- [x] `fetch_boundaries.py`: urban areas around Dublin, restricted flag,
  Act population, edition check
- [x] `fetch_applications.py`: scan, classify, override, tag, write
  GeoJSON and CSV; applicant fields dropped
- [x] `classify.py`: explicit and possible tiers, retention flag,
  decision normalisation; tests
- [x] daily refresh and test workflows
- [x] hand review of every match, recorded in `data/review.csv`, and the
  classifier tuned from it, including a recall check: every Dublin
  description using nearby wording (self-catering, holiday, tourist,
  letting, short stay, serviced) was read, which found eight misses
  (now matched) and confirmed the rest as hostels, tourist offices,
  opening hours, and cycle parking. Result on 13 Dec 2026: 115
  applications, 82 inside restricted areas, all reviewed
- [x] decision tracking: a changelog of added applications and outcome
  changes (pending to refused, appeal decided), extending the derelict
  `update_changelog.py` approach to status transitions, with the commit
  hash stamped in
- [x] `history.json`: counts by outcome and inside/outside per change,
  for sparklines

### Phase 2: site (this branch)

- [x] Map: restricted areas tinted and outlined, other urban areas
  dashed (clickable, so a point's context is visible); application
  points coloured by outcome (Okabe-Ito), retention shown by a dark
  outline; popups with outcome, area, tier, dates, description, and the
  council link (http(s) only). The full 2 MB boundary file is loaded
  as is; simplify a display copy if load time suffers (tagging keeps
  using the full one).
- [x] Filters: area (all, restricted, elsewhere), outcome, retention
  only, council, and free-text search over address, number, and
  description; the map, table, and count follow them.
- [x] KPIs: total, inside restricted areas, refusal rate inside among
  decided, retention, awaiting decision, and applications since the
  window to apply opened on 23 Oct 2026.
- [x] Sortable table; a row click or Enter flies to the application and
  opens its popup.
- [x] Recent changes from `changelog.json`, theme tokens and fonts from
  the derelict site, light and dark themes, and `?embed` (map only).
- [ ] Hex density overlay: deferred; at 115 points the points read
  better than bins. Revisit if counts rise into the hundreds.
- [ ] Social preview image, and GitHub Pages once the repo is public.

### Phase 3: charts, appeals, feed (this branch)

- [x] Monthly applications stacked by outcome, from 2019 (earlier ones
  noted, not drawn), switching to quarters on narrow screens; markers
  at 1 Jul 2019 (S.I. 235/2019, rent pressure zones), 23 Oct 2026, and
  2 Dec 2026, with 1 Feb 2027 and 22 Oct 2028 listed as still to come
  and drawn once the axis reaches them. Follows the page filters;
  keyboard and pointer tooltips; a table view of every number.
  Outcome colours re-checked with a CVD validator: the dark-theme hues
  were re-stepped, and invalid and withdrawn now share one neutral
  (four hues and two greys cannot all be told apart).
- [x] Refusal rate by authority: refused share of decided applications
  (counting appeal decisions), for all shown, inside and outside the
  restricted areas, and each council. Follows the page filters except
  outcome.
- [x] Decision times: weekly histograms for council decisions (receipt to
  decision) and appeal decisions (lodging to decision), stacked by
  outcome, each with its own scale and a median line; reference lines
  at 8 weeks (2000 Act s.34(8)) and 18 weeks (s.126 objective). Invalid
  applications and one appeal with dates out of order are left out, and
  the note says so. The 8 weeks is extended by further-information
  requests, so the table's "within period" is not a lateness rate.
- [x] Join ACP appeal cases on the case number in `appeal_ref`: 29 of 31
  appeals match (the other two were decided in 2009 and 2011, before the layer
  starts). ACP's decision is preferred; it corrected WEB2664/24 (NPAD:
  split; ACP: refused) and supplied WEB2028/26's decision of 23 Oct
  2026, which NPAD lacks. An open appeal makes the outcome pending.
  Case links in popups. Case polygons not yet used.
- [x] Atom feed (`feed.xml`) of the changelog: new applications,
  decisions, appeals, and removals, with tag-URI ids and the newest
  change as the feed's updated time, so it changes only with the data.
- [x] Applicant clauses removed from descriptions (`redact.py`): eight
  descriptions quoted the notice's applicant, some of them private
  individuals. Earlier commits on this branch hold the unredacted text;
  rewrite or squash the history before the repo is made public.
- [x] Site outlines at zoom 14 and above (`data/sites.geojson`): NPAD
  layer 1 matched on application number and authority (`SiteId` is
  empty in layer 0), 90 of 115; ACP case polygons for two appealed
  Fingal applications, as Fingal publishes none. Every outline contains
  its point. Outlines follow the filters and open the popup.
- [x] GeoParquet 1.1 copies in ITM of applications, sites, and urban
  areas (`export_geoparquet.py`, adapted from the derelict repo);
  deterministic for pinned versions.
- [x] Council links for DCC applications, from NPAD and the weekly
  lists: `application-details/?ref=<reference>` on the DCC portal
  redirects to the application (checked by hand on 14 Dec 2026 for
  2165/19 and WEB3878/26; an unknown reference gives a blank page).

## Open questions

- NPAD coverage of Dublin City Council looks incomplete: the first scan
  (13 Dec 2026) found 24,878 DCC records against 39,162 for DLR, and DCC
  records only from 2019. Quantify against the council's weekly lists.
- Dun Laoghaire-Rathdown has no matches at all in the first scan: check
  whether its short lets are described differently.
- Purpose-built student accommodation let to tourists outside term (about
  20 DCC applications, 2019-2024) is excluded as a distinct use. It could
  be published as its own tier if wanted.
- Five applications convert short-stay units back to long-term homes
  (four at Citywest, Saggart; one in Fingal). They are excluded in
  review for now; a "leaving short-let use" tier would let the site show
  both directions.
- Hostels and guesthouses are excluded throughout, including a dwelling
  converted to a guesthouse (SD24A/0203W). Revisit if loss of homes to
  any tourist use is the measure wanted.
- Section 5 declarations and conditions that mention short lets only to
  rule them out are excluded by override; a negation pattern may be worth
  adding if more appear.
- Points without geometry are invisible to the envelope selection;
  quantify how many Dublin records lack coordinates.
- Applications whose site straddles a restricted-area boundary are tagged
  by NPAD's point only.

## Caveats to publish

Keyword classification finds only applications that use the words, so
counts are a floor. "Retention" means the application seeks retention of
something, which may be other works in the same application.
