# Identification review

This page evaluates the identification rules described in
[How applications are identified](identification.md) against the full
Dublin record, and proposes changes. The figures are from snapshots taken
on 13 December 2026: every NPAD record in the Dublin envelope (118,223 in
the four councils) and every A Coimisiún Pleanála (ACP) case for the four
councils (10,156).

## Summary

The text rules are accurate on what they read. Most missed applications
are missed because NPAD does not hold them, or holds a truncated
description.

| Finding | Effect |
|---|---|
| NPAD last loaded Dublin City Council (DCC) data on 31 July 2026; the other councils were loaded on 3 December 2026 | Every DCC application received since August 2026 is missing, and decisions on DCC applications made since then are not recorded |
| NPAD has no DCC records received before 2019 | DCC applications from 2017 and 2018, when DCC enforcement against short lets began, are missing |
| NPAD truncates every Dún Laoghaire-Rathdown (DLR) description to 80 characters | DLR applications are found only if the words appear in the first 80 characters; one DLR match in total |
| Some DCC applications received since 2019 are missing from NPAD | At least four DCC short-let applications appealed in 2025 and 2026 have no NPAD record |
| The explicit pattern does not match "short term lets", or misspellings such as "lettng" | Five applications in NPAD are missed |
| All seven explicit false positives have one of three causes: negation, a change of use away from short lets, or another use as the head noun | Each needed a review exclusion; a clause-aware rule removes all seven |
| Review can add an application but has never done so | No process puts near misses in front of a reviewer |
| 115 published applications cover about 90 sites | Invalid applications resubmitted a week later count twice |

## Method

1. Fetch the planning authority, number, type, description, address,
   dates, decision, and appeal reference of every NPAD record in the
   Dublin envelope.
2. Fetch every ACP case whose planning authority is one of the four
   councils, with its description (`DEVDESC`).
3. Run the current rules over both, and compare the result with the 134
   decisions in `data/review.csv`.
4. Search the NPAD descriptions with 21 broader patterns (for example
   `touris`, `holiday`, `guest accommodation`, `B&B`, `short stay`,
   `rental`), read every hit the current rules do not publish, and record
   the relevant ones.
5. Build a prototype of revised rules and compare it with the current
   rules and the review decisions.

## Coverage of NPAD

### Records by year received

| Year | DCC | DLR | Fingal | SDCC |
|---|---:|---:|---:|---:|
| 2016 | 0 | 1,372 | 1,186 | 965 |
| 2017 | 0 | 1,508 | 1,288 | 930 |
| 2018 | 0 | 1,542 | 1,314 | 1,033 |
| 2019 | 3,558 | 1,384 | 1,286 | 999 |
| 2020 | 3,007 | 1,275 | 1,263 | 1,009 |
| 2021 | 3,405 | 1,633 | 1,548 | 1,159 |
| 2022 | 3,654 | 1,441 | 1,350 | 1,036 |
| 2023 | 3,196 | 1,350 | 1,330 | 1,028 |
| 2024 | 3,263 | 1,702 | 1,736 | 1,041 |
| 2025 | 3,093 | 2,026 | 1,780 | 1,187 |
| 2026 (to 13 Dec) | 1,702 | 1,905 | 1,513 | 1,026 |

Regular records start in 1999 for SDCC, 2002 for DLR, 2011 for Fingal, and 2019 for DCC.
By month, DCC has between 186 and 341 records in every month from January
2024 to July 2026, and none from August 2026. The other three councils
have records to the end of November 2026.

NPAD stamps each record with the date it was loaded (`ETL_DATE`). Every
DCC record has the date 31 July 2026; Fingal, DLR, and SDCC records have
3 December 2026. The DCC load stopped: NPAD neither adds DCC applications
nor updates their decisions. 291 DCC records received since May 2026 have
no decision in NPAD.

### Cross-check against appeals

An ACP appeal case carries a case number that NPAD records in the appeal
reference of the council application. The share of ACP appeal cases that
some NPAD application refers to gives a rough measure of completeness. It
understates completeness, because NPAD also omits some appeal references.

| Year lodged | DCC | DLR | Fingal | SDCC |
|---|---:|---:|---:|---:|
| 2018 | 0% | 85% | 85% | 90% |
| 2019 | 60% | 86% | 91% | 82% |
| 2020 | 85% | 85% | 90% | 79% |
| 2021 | 86% | 87% | 83% | 82% |
| 2022 | 80% | 89% | 73% | 86% |
| 2023 | 69% | 70% | 55% | 61% |
| 2024 | 74% | 79% | 73% | 74% |
| 2025 | 69% | 82% | 80% | 85% |
| 2026 | 40% | 85% | 83% | 86% |

DCC from 2020 to 2025 is close to the other councils. DCC 2026 is not.

### Truncated descriptions

Every DLR description in NPAD is 80 characters or shorter, and 8,699 are
exactly 80. Many stop before the use is named ("Permission for the (i)
construction of"). DLR D19A/0937, appealed to ACP as "Variation of
planning condition 2 ... to facilitate short term accommodation", is in
NPAD but not found, because the words fall after the 80th character. Other
councils' descriptions are not truncated (SDCC's longest is 11,049
characters).

### Short-let cases that ACP holds and NPAD does not

The current rules match 50 ACP case descriptions for the four councils. 25
are already published. Of the other 25:

- 15 are section 5 referrals ("whether the use of ... for short term
  letting is or is not development"), which are not planning
  applications and are not in NPAD. 8 of them concern apartments in one
  building (Chancery Hall, Dublin 7, 2018).
- 3 are appeals whose council application is in NPAD and was deliberately
  excluded in review (F17A/0196, WEB1649/25) or not found because of DLR
  truncation (D19A/0937).
- 7 are DCC appeals whose council application is not in NPAD: three from
  2017 and 2018, before NPAD's DCC records start, and four from 2025 and
  2026 (cases 323774, 500953, 502394, 502396). Two of these are the change
  of use of 12 apartments at 9A and 9B Abbey Street Lower from long-term
  residential letting to short-term letting.

## Text rules: recall

The broad searches found few applications that the current rules should
have found and did not:

- The explicit pattern accepts `let`, `letting`, and `lettings` after
  "short term", but not `lets`. Missed: DLR D23A/0428 ("change of use from
  domestic residential to short term lets"), and three DCC applications for
  "six ensuite bedroom short term lets" in Temple Bar (4106/24,
  WEB2933/25, WEB2943/25).
- A misspelling is missed: DCC 3431/20 ("short term lettng").

The other hits were other uses: tourist hostels, student accommodation let
to tourists outside term, guesthouses and B&Bs, glamping pods, car and
bicycle parking, car rental, and bank holiday working hours. "Airbnb",
"21 nights", "90 days", and booking-platform names occur almost nowhere
in NPAD descriptions.

Three groups of applications are outside the current definition but could
be published as their own categories. Each is a decision about scope, not
an error:

| Category | Applications | Example |
|---|---:|---|
| A dwelling converted to a guesthouse, B&B, or hostel | about 15 | DCC 2333/21: "residential use (5 no. two bed flats) to bed and breakfast accommodation" |
| Student accommodation used for tourists outside term | about 16 | DCC 3767/20: "temporary use of part of the existing Student Accommodation for tourist or visitor accommodation" |
| Short-let units converted back to long-term homes | 5 | SDCC SD18A/0368: "change of use of 32 apartments from short term tourist accommodation to residential use" |

One application falls between the rules: SDCC SD12A/0006 converts "140
aparthotel suites ... to 140 holiday apartments". It is dropped because
"aparthotel" is an excluding term, though it names the use being left.

## Text rules: precision

The 134 review decisions cover every current match:

| Tier | Included in review | Excluded in review | Precision |
|---|---:|---:|---:|
| Explicit | 78 | 7 | 92% |
| Possible | 37 | 9 | 80% |

The seven explicit false positives:

| Application | Cause |
|---|---|
| SDCC ED26/0110 | Negation: "not to be sold, subdivided or used for short-term letting" |
| SDCC SD16A/0441, SD18A/0368, SD22A/0082 | Change of use away from short-term letting |
| DCC WEB1408/26, WEB1414/26 | Another use as the head noun: "short-term let hostel accommodation" |
| DCC DSDZ2074/19 | A building name: "Airbnb Warehouse" |

The nine possible-tier false positives are harder to tell apart by rule:
accommodation ancillary to a temple or retreat, "holiday homes" quoted in
a condition being changed, a school demolishing former short-stay blocks,
and a family accommodation facility.

## Prototype

A prototype of revised rules was run over the same data. It:

1. Normalises the text: lower case, one form of "short-term", common
   misspellings of "letting" and "accommodation", and the spellings of
   "Airbnb".
2. Splits the description into clauses at semicolons, bullets, list
   markers such as "(ii)" and "b)", and sentence ends (not after "no.",
   "ref.", or "sq.").
3. Judges each clause. A match is rejected when a negation precedes it in
   the clause ("not to be ... used for", "shall not", "prohibit"), when it
   lies on the "from" side of a change of use ("change of use from A to
   B", "change of use of A to B") and the "to" side has no short-let term,
   or when a hostel, hotel, guesthouse, or student use follows it as the
   head noun.
4. Applies the excluding terms to the whole description, as now, except
   where they appear only on the "from" side of a change of use.
5. Records the matched phrase and the reason for each decision.

Results against the review decisions:

| | Current rules | Prototype |
|---|---:|---:|
| Published applications kept | 115 | 115 |
| Explicit false positives | 7 | 0 |
| Possible false positives | 9 | 8 |
| New matches (all checked: short lets) | 0 | 5 |

The prototype gives the same result as the current rules on all 10,156
ACP case descriptions.

## Proposals

Each proposal states what it changes and what it needs. They are
independent, and ordered by their effect on the counts.

### 1. Check each council's data is current

Warn in the refresh log, and fail the scheduled run, when a council's
latest received date in NPAD is more than 30 days old. The DCC gap since
August 2026 went unnoticed for four months. Cost: a few lines in
`fetch_applications.py`.

### 2. Fix the explicit pattern

Accept `lets` after "short term", and normalise misspellings before
matching. Adds five applications now. Cost: a pattern change and tests.

### 3. Make the rules clause-aware

Adopt the prototype's negation, change-of-use direction, and head-noun
checks, and publish the matched phrase with each application so that a
reader can see why it was included. Removes all seven explicit false
positives without review rows. Cost: a rewrite of `stl_tier`, with the
review decisions as its test set.

### 4. Read ACP case descriptions

Run the rules over ACP's Dublin cases on each refresh. Use them to flag
short-let appeals whose council application is not published, which
detects NPAD gaps such as the four DCC cases above. Optionally publish
section 5 referrals as a separate record type. Cost: one more query per
refresh; the ACP layer has no council reference field, so matching an
appeal to its application uses NPAD's appeal reference or the site.

### 5. Fill NPAD's gaps from other sources

Collect DCC's weekly lists every week, and treat `Retention (STL)` as an
explicit match. Ask DLR for permission to use its layer. See
[Other sources](#other-sources). Without these, DLR stays close to
invisible and DCC after July 2026 stays missing; DCC before 2019 needs an
extract from DCC.

### 6. Queue near misses for review

Write the hits of the broad searches that the rules reject to a
candidates file, with the matched phrase, so that a reviewer can add an
application with an `include` row. Today review can only remove matches.
Cost: a second, wider pattern set and a file in `data/`.

### 7. Group related applications

Give applications at the same site (same normalised address, or same
point) a shared site identifier, so that the page can count sites as well
as applications. 48 of the 115 applications share a site with another.

### 8. Decide the optional categories

Decide whether to publish the three categories above, each as its own
tier, so that the site can show them or filter them out. The rules for the
first and third exist in the prototype.

### Not proposed: a trained classifier

With 115 positives among 118,223 records and 134 labels, a statistical
text classifier would have too little training data to improve on rules,
and its decisions would be harder to audit than a rule and a matched
phrase. The review log remains the record of judgement.

## Other sources

These sources were checked on 13 December 2026.

| Source | Coverage | Description text | Licence | Use |
|---|---|---|---|---|
| DCC weekly planning lists (one Word file per area per week, on dublincity.ie) | DCC, the last eight weeks only | Full proposal, application type, location, registration date, decisions, appeals, section 5 | Not stated | The only open source of current DCC applications |
| A Coimisiún Pleanála `Cases_2016_Onwards` layer | National, cases lodged from July 2013 | Full description (`DEVDESC`), up to 4,000 characters | CC BY 4.0 | Appeals and section 5 referrals; detects NPAD gaps |
| Fingal `PlanningApplicationsFingal` layer | Fingal, 1991 to date, updated daily | Cut at 200 characters | CC BY 4.0 | Check on NPAD's Fingal records; adds nothing for short lets now |
| DLR `DecidedPlanningApplications` layer | DLR, about 2002 to date | Cut at 500 characters; includes section 5 | Use needs DLR's permission | Would fix most of the DLR truncation |
| SDCC `Planning_Register` layer | SDCC | None | CC BY | Reference numbers only |
| Council Agile Applications portals | Each council; DCC from 2005 | Full | Not stated | Blocked automated access |

### DCC weekly lists

The eight lists online on 13 December 2026 (weeks 42 to 49 of 2026) hold
1,529 entries. DCC records retention applications for short-let use
under their own application type, `Retention (STL)`; the earliest in the
lists was registered on 24 November 2026. NPAD has no such type
for any council. The lists contain seven short-let applications registered
between 30 October and 4 December 2026, none of them in NPAD. Two of them
are for aparthotels with more than 100 units together (WEB3878/26,
WEB3886/26).

The lists contain applicant names. The pipeline archives the text with the
applicant field removed.

### Fingal register

A server-side search of the Fingal layer for "short term let" returns nine
applications. All nine are in NPAD and already published.
