# How applications are identified

This page explains how the pipeline decides that a planning application is
about short-term letting, and lists the rules it applies. For an evaluation
of these rules against the full Dublin record, the gaps found, and proposed
changes, see [Identification review](identification-review.md).

## Overview

No national planning dataset records whether an application concerns
short-term letting: the National Planning Application Database (NPAD) has
no use class or short-let flag. The pipeline therefore reads the free text
of each development description and applies keyword rules, and a person
then reads every match.

The process has five stages:

1. Select every NPAD record in the four Dublin authorities.
2. Classify each description into a tier, or none.
3. Apply the hand-review log, which can exclude a match or add an
   application the rules missed.
4. Remove applicant names from the description.
5. Add the urban area, the restricted-area flag, and the decisions.

All five run in `scripts/fetch_applications.py`; the rules are in
`scripts/classify.py`.

## Selection

NPAD's ArcGIS service times out on attribute filters that cannot use an
index, such as a `LIKE` over the description or an equality on the planning
authority. Spatial and object-id queries are indexed. The fetch therefore:

1. Lists the object ids of every record whose point falls inside the
   envelope `DUBLIN_BBOX` (`scripts/config.py`), which encloses the four
   authorities with a margin.
2. Fetches the planning authority, application number, application type,
   and description for those ids, in batches of 1,000.
3. Keeps records whose `PlanningAuthority` is one of the four Dublin
   councils (`AUTHORITIES` in `scripts/config.py`). Records from Meath,
   Kildare, and Wicklow inside the envelope are dropped.

A record with no geometry cannot be selected by the envelope. How many
Dublin records lack geometry is not known.

NPAD has no DCC records loaded after 31 July 2026. For DCC applications
received since then, the pipeline also reads the council's weekly lists:

1. `scripts/fetch_dcc_lists.py` downloads each list on the council's
   page that is not yet in `data/dcc_lists/`, and writes it as text
   without the applicant fields.
2. `fetch_applications.py` reads every archived list, takes the entries
   from the lists of applications received, and adds any later decision.
3. Entries whose application number NPAD already holds are skipped.

## Classification

`stl_tier(description)` returns `explicit`, `possible`, or `None`. The
whole description is matched as one string, case-insensitively.

### Explicit tier

The description names short-term letting. Any one of these matches:

| Pattern | Matches, for example |
|---|---|
| `short term` or `short-term`, then up to three words, then `let`, `letting`, `lettings`, `rental`, `rentals`, or `tourist` | "short term letting", "short-term residential letting", "short term or long term letting", "short term tourist accommodation" |
| `short let`, `short lets`, `short letting`, `shortlet` | "use as a short let apartment" |
| `airbnb`, `air bnb` | "use of the dwelling for Airbnb" |
| `21 nights`, `twenty-one nights` | "letting for periods of 21 nights or less" |

An entry in DCC's weekly lists with the application type
`Retention (STL)` is explicit whatever its description says.

An explicit match is always kept by the rules. Only review can remove it.

### Possible tier

The description uses a term that often means short-term letting but also
describes other uses:

| Pattern | Matches, for example |
|---|---|
| `holiday` with `let`, `lets`, `letting`, `home`, `homes`, `apartment`, `apartments`, `accommodation`, or `rental` | "change of use from dwelling to holiday let" |
| `tourist`, `tourism`, or `visitor`, then `accommodation` | "use as tourist accommodation" |
| `serviced apartment`, `serviced apartments` | "two serviced apartments" |
| `self-catering`, then up to two words, then a unit noun (`accommodation`, `unit`, `apartment`, `holiday`, `guest`, `cottage`, `lodge`, `chalet`) | "short term self-catering accommodation" |
| `short-term lease`, `short-term leasing` | "accommodation for short term lease" |
| `short term` or `short stay`, then up to three words, then `accommodation`, `residential`, `apartment`, `unit`, `studio`, or `stay` | "8 no. short stay apartments" |

"Short stay" alone is not matched, because in NPAD it mostly describes
bicycle and car parking ("16 no. short stay visitor spaces").

A possible match is dropped when the description anywhere contains an
excluding term: `hotel`, `aparthotel`, `hostel`, `guest house`, `student`,
`homeless`, `emergency accommodation`, `international protection`,
`nursing home`, `care home`, or `respite`. These are separate uses: tourist
accommodation of another category, purpose-built student accommodation let
to tourists outside term, or social care.

Misspellings of "accommodation" with one `m` are matched.

### Retention

`includes_retention` is true when the application type contains
"retention" or the description contains the word "retention". The
retention may concern other works in the same application. "Retain" is
not matched, because it mostly describes existing fabric being kept.

## Review

Every application a person has read has a row in `data/review.csv`:

| Column | Content |
|---|---|
| `authority` | `DCC`, `DLR`, `Fingal`, or `SDCC` |
| `application_number` | As NPAD gives it |
| `decision` | `include` or `exclude` |
| `note` | Free text; required for `exclude` |

The review decision overrides the rules:

| Rules | Review | Result |
|---|---|---|
| `explicit` or `possible` | none | Published, `reviewed` false |
| `explicit` or `possible` | `include` | Published, `reviewed` true |
| `explicit` or `possible` | `exclude` | Not published |
| none | `include` | Published with tier `curated`, `reviewed` true |
| none | none or `exclude` | Not published |

A new match therefore appears on the site before review, marked as not
reviewed, and the refresh log lists it. The fetch stops with an error on
an unknown decision, an exclusion without a note, or a duplicate row. It
warns about `include` rows that no longer match an NPAD record.

The review so far excludes hostels and guesthouses, accommodation
ancillary to another use (a prayer hall, a retreat), conditions or
declarations that mention short lets only to rule them out, and
conversions from short-stay units back to long-term homes.

## Location

NPAD gives each application a point. The DCC lists do not: a matching
list entry is published only when `data/locations.csv` has a row for it,
with a longitude, latitude, precision (`address` or `street`), and a note
on the source of the point. Until then the fetch warns that it holds the
entry back.

## Redaction

`scripts/redact.py` replaces the applicant clause of a statutory notice
copied into the description ("We, NAME, intend to apply") with
`[applicant]`, at the start of the description or after any heading that
ends in a colon or full stop. The refresh warns about any description that still opens
"I," or "We,". Applicant name and address fields are never fetched into
the output.

## Enrichment

Each published application gets:

- `urban_area`, `restricted`: the CSO 2022 urban area that contains the
  NPAD point, and whether the 2026 Act restricts it. A site that straddles
  a boundary is tagged by its point only.
- `council_outcome`, `appeal_outcome`, `outcome`, `appeal_pending`:
  decisions normalised by keyword. Appeal decisions come from A Coimisiún
  Pleanála's case layer where the case number in NPAD's appeal reference
  matches one; ACP's record is preferred, as NPAD's lags it.

## Limits

- An application is found only if its description uses the words. The
  counts are a floor.
- The rules read NPAD only. Where NPAD is incomplete or truncates the
  description, applications are missed. See
  [Identification review](identification-review.md) for measured gaps.
- Each application is counted separately. A resubmission after an invalid
  application, or a second application for the same development, is a
  second record.
