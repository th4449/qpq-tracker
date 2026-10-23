# What this database can show that nobody else can: analysis proposals

Written 2026-10-23, after the site-wide accuracy review of the same date. Every
figure below was computed from the production database on 2026-10-23 and is
quoted to show feasibility, not as a finding; each proposal says what must be
cleaned or ingested before its result can be published.

## Where the data is deep, and where it is thin

The 2024-cycle rows break down like this (conduit memo lines and
self-transfers excluded; figures after migration 282 retyped 1,028 committees
as PACs):

| Flow | Rows | Dollars |
|---|---|---|
| Individuals into PACs, super PACs and committees | 1,086,294 | $4.44B |
| Committee to committee (PAC, party, candidate committee) | 178,084 | $3.91B |
| Independent expenditures for or against candidates | 12,822 | $1.74B |
| Corporations into PACs and super PACs | 30,565 | $1.28B |
| PACs into candidates, booked on the person | 9,137 | $80M |
| Individuals into candidates, booked on the person | 3,995 | $11M |

Only 270 of the 708 members of Congress with a bioguide id have any 2024
receipt booked on their person entity. Some of their receipts sit on their
principal campaign committees, which are separate entities and are not yet
linked to the member by `fec_candidate_id` throughout. In practice the
database is an outside-money and intermediary database, not a
candidate-receipts database. That is the right asset for an anti-corruption
organisation, because the intermediary layer is exactly what other public
databases do not resolve. But any analysis whose dependent variable is
"money to the member" must first link every principal committee to its
member and ingest Schedule A for the committees it studies. The proposals
are ordered by what can be done with the data as it stands.

## 1. The traceability census: how much of outside money can be followed to a person?

**Question.** For every dollar that reached a super PAC in 2024, how many hops
back can you go before the trail ends at an entity that does not disclose its
own funders, and what share ends there?

**Why only here.** It needs resolved entities across FEC committees, IRS
nonprofits and LLC donors plus the multi-hop `pac_attribution` paths. No other
public database joins those.

**Feasibility.** At hop one, 2024 receipts of PAC-type recipients classify as:
natural persons $4.18B; other committees, traceable one more hop, $3.78B;
corporations and other organisations $1.08B; nonprofits labelled
501(c)(4)/(5)/(6) or unknown nonprofit $248M; LLC, LP or trust names $62M.
The $3.78B of committee money and the $1.08B of organisation money is where
the census does its work: each must be classified by disclosure regime (FEC
committee that itemises; 501(c) nonprofit; LLC with no beneficial owner on
record; foreign-owned entity). The site already publishes one instance:
AIPAC's 501(c)(4) supplied $51.6M of the United Democracy Project's receipts
since 2022. The census is the general quantity.

**Before publishing.** Add a `disclosure_regime` field on entities (FEC
itemising committee / 501(c)(3) / 501(c)(4) / 501(c)(6) / LLC-opaque /
corporation / individual), populated from FEC committee type, ProPublica 990
tax status and name patterns, then hand-check the top 200 opaque donors by
dollars. Publish the error rate of the classifier alongside the result.

## 2. The reward-money census: giving that arrives after the vote or after the win

**Question.** What share of corporate and PAC money reaches a candidate after
election day, or arrives in the weeks after a specific floor vote? Money given
after the outcome is known cannot be buying an election; it is buying access,
or saying thank you. The December 2024 Coinbase transfers ($25.0M into the
Fairshake network after the votes were counted, already on the home page) are
one instance.

**Why only here.** Dated transactions, roll-call dates and election dates on
one resolved identity.

**Feasibility.** The vote side is ready: 539,359 roll-call votes on 3,167
outcomes from July 2022 to September 2026, for 1,405 members. The money side
is not: see the coverage table above. The election side is also not ready:
`election_results` carries 192 seed rows that mark every sitting member as a
2024 winner whether or not they were on the ballot, and 76 candidates with
contradictory duplicate rows (the review quarantines these). A run on the
sourced rows alone today finds post-election PAC money for only 96 candidates,
which says nothing.

**Before publishing.** (a) Ingest FEC Schedule A for the principal committees of
all 2023-2026 members (roughly 1,100 committees; the FEC API allows 1,000
requests an hour, so this is a two-week batch job under the existing cron
pattern); (b) load 2024 general-election results from the FEC's official
results file with a `source_url` per row; (c) then run the event study in
Research Case Study 2 (docs/reports/QPQ-Research-Case-Studies.md) with the
member as their own control.

## 3. Publish the negative result: the September 2026 contract-timing study

**What exists.** `contract_proximity_company_results` holds permutation tests
for 128 contractor families with corporate PACs, asking whether PAC and officer
giving clusters within 7 and 30 days of federal contract actions of $7.5M or
more, against a null built by shuffling dates. The result: 5 of 128 families
are significant at the 5% level on the 30-day test and 6 on the 7-day test.
Under the null you would expect about 6.4 of 128. The study found no timing
signal.

**Why it is worth publishing.** An anti-corruption organisation that publishes
only hits is not believed when it publishes one. "We tested the most obvious
quid-pro-quo pattern across 128 contractors, 50,132 contract transactions and
every PAC cheque, and found nothing beyond chance" is a result the field lacks,
and it earns the right to be believed on the data-center study. The 4,151
individual pairs in `contract_proximity_pairs` are correctly held back as
"timing leads only" and should stay internal.

**Before publishing.** Write up the method (windows, null construction, officer
employer rule) and the multiple-comparison correction; state plainly that
absence of a timing signal is not absence of influence (the money may be
steady, not timed).

## 4. The revolving-door loop: former staff, their new clients, and their old boss

**Question.** When a former chief of staff or committee counsel registers to
lobby, do their new clients' PACs give to the member or committee they came
from, and does the member's voting on those clients' bills move?

**Why only here.** `lda_lobbyist_positions` holds 279,064 filing-by-lobbyist
rows with the covered-position text as filed ("Chief of Staff, Rep. Brett
Guthrie"; "Senior Counsel, House Financial Services Committee"). Parsing the
member or committee name out of that text and resolving it to the bioguide
identity gives a staff-to-member map no public database offers, and the
clients' PACs are already in `donations`.

**Feasibility.** The text is parseable for the common forms ("CoS for Sen. X",
"Legislative Director, Rep. X", "Counsel, House <Committee>"). Expect to
resolve roughly two thirds of rows; publish the resolution rate.

**Before publishing.** Build the parser with a labelled sample of 500 rows and
report precision; join client to client PAC through `fec_committee_id`
(migration 152 pattern); state that giving by a client's PAC to a former
employer is lawful and common, and report it as a rate against the baseline of
members with no former staff at that firm.

## 5. The payer-of-record method, applied beyond data centers

**What the data-center study established.** In sixteen states the political
payer behind data-center policy was usually the regulated utility, not the
hyperscaler, and the money went to legislators, governors and elected utility
commissioners. The payer rows are state filings, reconciled to the payers' own
reports in seven states.

**Extension.** The same method applied to the other regulated-monopoly
questions decided at state level: hospital certificate-of-need repeals,
insurance rate cases, pipeline siting, and gambling expansion. Each has an
identifiable payer class, an identifiable decision body and dated filings in
the same sixteen state systems the study already reads.

**Before publishing.** The review found the payer rule applied
inconsistently: an executive's personal cheques inside "corporate and PAC
giving", 2015-2022 Louisiana rows inside a 2023-2026 total, and Meta's money
to its own state committees counted while other self-transfers were
excluded. Migration 283 fixed all three for the data center study (payer
total now $148.4M across 16 states). Write that rule (donor type, recipient
type, self-transfer tag, date window) as one shared SQL function before the
method is reused, so each new study inherits it rather than re-deriving it.
Also separate money to candidates and officeholders from money to ballot
measure and independent-expenditure committees, which the study's California
total mixes.

## 6. Who funds the funders: a published ranking of multi-hop attribution

Research Case Study 1 (re-rank the top 200 donors by attributed giving through
`pac_attribution`) remains the most distinctive thing this database can do and
remains blocked. `pac_attribution` currently carries an attributed total of
$1.48B against a "floor" total of $74.2B, because `floor_amount` is the
smallest single leg of a path rather than an end-to-end floor; the review
relabels it on the site. Publish nothing from this table until the floor is
recomputed as a true end-to-end minimum and the conduit defect in the research
note is closed.

## 7. A capture index with a disclosed error rate

Research Case Study 7 (one composite per sector: concentration of giving, share
of the relevant committee receiving money, vote alignment, lobbying intensity)
is the most publishable single artefact, and the review shows why it is not
ready: sector tags on party and candidate committees made the DSCC a
"pharmaceuticals key player" until migration 282 stripped them; 2,069
`advocated_for` edges were inferred from PAC donations to voters and then used
to score alignment; committee membership rows carry no dates. Each of those is
fixed or being fixed in the review; the index should be built only on
donor-side sector tags, cited advocacy positions, and dated committee tenure
from the unitedstates/congress-legislators history file.

## 8. Named-bill lobbying beside the votes on the same bill

**Question.** When a client's LDA filing names a specific bill, how did the
members its PAC funded vote on that bill, compared with members it did not
fund, in the same chamber and party?

**Why only here.** The filing names the bill (`lobbying_filings.bills_referenced`),
the client's PAC is resolved to the client, its giving is dated, and the
roll calls on that bill are in `votes` with a resolved member identity. No
public database joins those four.

**Feasibility.** About 1,300 to 1,550 filings a year name a bill, and 3,986
outcomes carry a bill slug. The join needs bill-name normalisation: filings
write "H.R. 4763", "Farm Bill" or "Ukraine supplemental", while outcome slugs
read "117-ira-drug-pricing". Restrict the first pass to filings that give a
bill number, which normalise mechanically.

**Before publishing.** This study must not reuse the 9,523 keyword-matched
`lobbied_for` edges the review found on regulations ("ndaa" linking 124
clients to 52 unrelated rules): only a bill number written in the filing
counts. A filing does not disclose the client's position, so report the
comparison as "funded members' votes on bills the funder lobbied on", with
funded and unfunded members side by side and no claim about direction.

## Not recommended with current data

- **Congressional trading timing.** 6,971 of 7,064 trade rows are Senate rows
  from 2012-2020 with no disclosure date and no committee assignment; only 93
  rows are recent. The co-trading signal has no chance baseline. Ingest the
  House and Senate PTR feeds for 2023-2026 with committee assignments first.
- **Lobbying "spend on issue X".** A filing's amount covers every issue on it
  (about three per filing); summing by issue code gives $56.6B against $8.2B of
  actual spend. Report filings and clients per issue, not dollars, until an
  allocation rule is chosen and disclosed.
- **Anything that treats the "QPQ score" as a measure.** With 2,697
  `advocated_for` rows against 9 `advocated_against`, alignment is close to the
  member's yea rate. The review renames it donor-position vote alignment and
  excludes inferred and oppose-IE inputs; it is a descriptive statistic, not a
  corruption measure.
