// src/lib/dc-map/power-bills.ts
//
// What has happened to household electricity bills in the two counties'
// service areas, 2022 to 2026, as the record states it (PLAN.md section
// 15.2). Every line is a dated record with its own figure, link and access
// date: the State Corporation Commission's status reports to the General
// Assembly and its orders, NOVEC's own notices and annual report, JLARC's
// 2024 report, PJM's auction reports and releases, the Independent Market
// Monitor's analyses, and the acts of the General Assembly. The lines run
// in sequence. Where a record assigns a cause, the line quotes the record;
// the map assigns none of its own.
//
// `verified` says where the text was read: "primary", the publisher's own
// host; "copy", a verbatim copy on another host because the publisher's
// site disallows automated agents (scc.virginia.gov: `Disallow: /`), the
// canonical copy still to be opened by hand; "unverified", a search
// engine's copy of a page that has since changed. Public pages show only
// "primary" lines, and "copy" lines once the canonical copy is checked.
//
// Typical residential bill: 1,000 kWh a month, the SCC's definition.

export type BillUtility = "dominion" | "novec" | "region";
export type BillRecord = {
  date: string;
  utility: BillUtility;
  body: string;
  text: string;
  figure: string | null;
  source: { title: string; url: string; locator: string | null; accessed: string };
  verified: "primary" | "copy" | "unverified";
};

// The layer's short names to the record groups.
export const BILL_UTILITY_BY_SHORT: Record<string, BillUtility> = { Dominion: "dominion", NOVEC: "novec" };
export const BILL_UTILITY_LABEL: Record<BillUtility, string> = {
  dominion: "Dominion Energy Virginia", novec: "Northern Virginia Electric Cooperative (NOVEC)", region: "The PJM region, the General Assembly and JLARC",
};

const A = "2026-11-09";
const RD = (n: string, year: string) => `https://rga.lis.virginia.gov/Published/${year}/${n}/PDF`;

export const BILL_RECORDS: BillRecord[] = [
  // Dominion Energy Virginia --------------------------------------------
  {
    date: "2022-07-01", utility: "dominion", body: "State Corporation Commission",
    text: "The SCC's status report put Dominion's typical residential bill at $136.93 as of July 1, 2022, up $15.65 over the twelve months, with the fuel factor set on an interim basis.",
    figure: "$136.93 a month; up $15.65 in a year",
    source: { title: "SCC, Status Report on the Virginia Electric Utility Regulation Act, Sept. 1, 2022 (RD418)", url: RD("RD418", "2022"), locator: "PDF p. 7 and 17", accessed: A }, verified: "primary",
  },
  {
    date: "2023-07-01", utility: "dominion", body: "State Corporation Commission",
    text: "The typical bill stood at $125.12 as of July 1, 2023, down $11.81 over the twelve months, after an interim fuel-factor reduction of about $6.79 and three riders folded into base rates.",
    figure: "$125.12 a month; down $11.81 in a year",
    source: { title: "SCC, Status Report, Nov. 1, 2023 (RD572)", url: RD("RD572", "2023"), locator: "PDF p. 8", accessed: A }, verified: "primary",
  },
  {
    date: "2023-11-03", utility: "dominion", body: "State Corporation Commission",
    text: "The SCC issued a financing order letting Dominion securitize $1.275 billion of deferred fuel costs (case PUR-2023-00112); the charge appears on bills as a fuel securitization rider.",
    figure: "$1.275 billion securitized",
    source: { title: "SCC, Status Report, Nov. 1, 2024 (RD717)", url: RD("RD717", "2024"), locator: "PDF p. 22", accessed: A }, verified: "primary",
  },
  {
    date: "2024-02-28", utility: "dominion", body: "State Corporation Commission",
    text: "The SCC's final order in Dominion's 2023 biennial review (PUR-2023-00101) adopted an unopposed stipulation with a one-time $15 million credit to customers and a 9.7% return on equity.",
    figure: "one-time $15 million credit",
    source: { title: "SCC, Status Report, Nov. 1, 2024 (RD717)", url: RD("RD717", "2024"), locator: "PDF p. 25 and 26", accessed: A }, verified: "primary",
  },
  {
    date: "2024-07-01", utility: "dominion", body: "State Corporation Commission",
    text: "The typical bill stood at $133.74 as of July 1, 2024; its fuel column included a fuel securitization charge of $3.22.",
    figure: "$133.74 a month",
    source: { title: "SCC, Status Report, Nov. 1, 2024 (RD717)", url: RD("RD717", "2024"), locator: "PDF p. 14", accessed: A }, verified: "primary",
  },
  {
    date: "2025-07-01", utility: "dominion", body: "State Corporation Commission",
    text: "The typical bill stood at $149.92 as of July 1, 2025, up $8.75 over the twelve months and up $59.33 (65.49%) since July 2007, after an interim fuel-factor increase of about $8.95 for usage from July 1, 2025 (PUR-2025-00059, then pending).",
    figure: "$149.92 a month; up $8.75 in a year",
    source: { title: "SCC, Status Report, Oct. 31, 2025 (RD716)", url: RD("RD716", "2025"), locator: "PDF p. 8 and 15", accessed: A }, verified: "primary",
  },
  {
    date: "2025-10-01", utility: "dominion", body: "State Corporation Commission",
    text: "The same report gives \"the October 2025 customer bill of $159.57\" and lists the riders then proposed, which would take the typical bill to $170.55.",
    figure: "$159.57 a month in October 2025",
    source: { title: "SCC, Status Report, Oct. 31, 2025 (RD716)", url: RD("RD716", "2025"), locator: "PDF p. 6 and 15", accessed: A }, verified: "primary",
  },
  {
    date: "2025-11-25", utility: "dominion", body: "State Corporation Commission",
    text: "The SCC's final order in the 2025 biennial review (PUR-2025-00058) approved base-rate increases of $565.7 million for 2026 and $209.9 million for 2027, about $11.24 a month (7.5%) in 2026 and $2.36 more (1.5%) in 2027 on the typical bill. The order says the increase \"is being driven by commercial and industrial customers—specifically, data centers\", and it created rate schedule GS-5 from Jan. 1, 2027 for customers of 25 MW or more at a 75% load factor: 14-year contracts, minimum charges of 85% of contracted demand for distribution and transmission and 60% for generation, and collateral of $1.5 million per MW.",
    figure: "+$11.24 a month (7.5%) in 2026; +$2.36 (1.5%) in 2027",
    source: { title: "SCC, Final Order, Case PUR-2025-00058, Nov. 25, 2025 (verbatim copy hosted by NPR; the SCC's site disallows automated agents)", url: "https://npr.brightspotcdn.com/b6/ac/706130b64d2b8eee6a9832b97e48/20251125-virginiascc-dominionenergyruling.pdf", locator: "pp. 1 to 4, 15 to 17, 23 to 27", accessed: A }, verified: "copy",
  },
  {
    date: "2026-02-05", utility: "dominion", body: "SCC staff (Division of Utility Accounting and Finance)",
    text: "SCC staff wrote to Senator Lucas that if the Commission approved SB 253's allocation of net PJM capacity costs to the GS-5 class, the typical residential bill \"is estimated to decrease by approximately $5.52 per month in 2027\", with the GS-5 class up 15.80%. A staff estimate, not an order.",
    figure: "about $5.52 a month less in 2027, if adopted",
    source: { title: "SCC staff letter to Sen. Lucas, Feb. 5, 2026 (copy hosted by Bacon's Rebellion)", url: "https://www.baconsrebellion.com/wp-content/uploads/2026/02/Response-to-Senator-Lucas-Letter.pdf", locator: null, accessed: A }, verified: "copy",
  },
  {
    date: "2026-05-01", utility: "dominion", body: "Dominion Energy",
    text: "Dominion's report on the GS-5 class describes the 14-year term with a four-year ramp and the minimum charges, and says: \"The approved proposal protects all other customers and the Company's shareholders from stranded costs.\"",
    figure: null,
    source: { title: "Dominion Energy, GS-5 Large-Load Rate Class Report, May 2026", url: "https://sustainability.dominionenergy.com/GS-5%20Large%20Load%20Rate%20Class%20Report.pdf", locator: "pp. 6 to 7", accessed: A }, verified: "primary",
  },

  // NOVEC -----------------------------------------------------------------
  {
    date: "2025-01-01", utility: "novec", body: "NOVEC",
    text: "NOVEC's power cost adjustment became a credit of $0.008 per kWh, about $8 a month at 1,000 kWh, down from a credit of $18.35 a month in 2024. NOVEC's notice: \"driven by cost increases for generation capacity and transmission service that are largely outside of NOVEC's control\".",
    figure: "credit of about $8 a month, down from $18.35",
    source: { title: "NOVEC, Watts Current, Jan./Feb. 2025", url: "https://www.novec.com/About_NOVEC/upload/2025-JanFeb-WC-nobleed-compressed.pdf", locator: "p. 1", accessed: A }, verified: "primary",
  },
  {
    date: "2025-07-01", utility: "novec", body: "NOVEC",
    text: "The adjustment became a charge of $0.002 per kWh for the rest of 2025. NOVEC's notice: at its average use of 1,400 kWh, \"that amount of usage will cost an extra $14 per month\".",
    figure: "charge of $0.002 per kWh; about $14 more a month at 1,400 kWh",
    source: { title: "NOVEC, Watts Current, July 2025", url: "https://www.novec.com/About_NOVEC/upload/2025-July-WC_nobleed.pdf", locator: "p. 1", accessed: A }, verified: "primary",
  },
  {
    date: "2025-12-31", utility: "novec", body: "NOVEC",
    text: "NOVEC's annual report: 76 data centers on 33 campuses at the end of 2025, up from 14 accounts in 2015; 18 of its 74 substations serve only data centers; \"more than $1.7 billion in upfront costs for dedicated infrastructure\" directly assigned to them; the average residential cost of 1,000 kWh in 2025 was $134.09 a month.",
    figure: "$134.09 a month, 2025 average",
    source: { title: "NOVEC, 2025–2026 Annual Report", url: "https://www.novec.com/About_NOVEC/upload/2026-Annual-Report-forweb-compressed.pdf", locator: "pp. 15 and 29", accessed: A }, verified: "primary",
  },
  {
    date: "2026-01-01", utility: "novec", body: "NOVEC",
    text: "The adjustment rose 1.1 cents to a charge of $0.01320 per kWh, about $11.20 more a month at 1,000 kWh, according to a search engine's copy of NOVEC's notice; the live page has since been replaced.",
    figure: "about $11.20 more a month",
    source: { title: "NOVEC, power cost adjustment notice, Jan. 1, 2026 (search engine copy)", url: "https://www.novec.com/About_NOVEC/PCA-Power-Cost-Adjustment.cfm", locator: null, accessed: A }, verified: "unverified",
  },
  {
    date: "2026-07-17", utility: "novec", body: "NOVEC",
    text: "NOVEC said it had filed an update to its terms and conditions with the SCC to revise its rate classes for large-load customers, noting a data center rate classification the SCC approved in 1999, and planned a second filing on cost allocation.",
    figure: null,
    source: { title: "NOVEC news release, July 17, 2026", url: "https://www.novec.com/About_NOVEC/News_Release/nr071726.cfm", locator: null, accessed: A }, verified: "primary",
  },
  {
    date: "2026-11-01", utility: "novec", body: "NOVEC",
    text: "The adjustment rose 1.16 cents to a charge of $0.02482 per kWh, about $11.62 more a month at 1,000 kWh, and the distribution charge rose 5%, about $1.73, together about $13.35. NOVEC's notice says the regional wholesale cost of electricity is rising, and that \"costs created by large-load customers, such as data centers, are assigned to the customers that cause them\": more than $1.7 billion to date, \"not shared with residential members\".",
    figure: "about $13.35 more a month",
    source: { title: "NOVEC, Power Cost Adjustment page", url: "https://www.novec.com/About_NOVEC/PCA-Power-Cost-Adjustment.cfm", locator: null, accessed: A }, verified: "primary",
  },

  // The region: PJM, its market monitor, JLARC, the General Assembly -----
  {
    date: "2024-07-30", utility: "region", body: "PJM Interconnection",
    text: "PJM's capacity auction for 2025/26 cleared at $269.92 per MW-day across the region, against $28.92 for 2024/25, and at $444.26 in the Dominion zone, which was in the capacity market for the first time.",
    figure: "$269.92 per MW-day, from $28.92; Dominion zone $444.26",
    source: { title: "PJM, 2025/2026 Base Residual Auction Report, July 30, 2024", url: "https://www.pjm.com/-/media/markets-ops/rpm/rpm-auction-info/2025-2026/2025-2026-base-residual-auction-report.ashx", locator: "PDF pp. 7 to 9", accessed: A }, verified: "primary",
  },
  {
    date: "2024-12-09", utility: "region", body: "JLARC",
    text: "JLARC's report to the General Assembly found that \"data centers are currently paying their full cost of service\" and that \"a typical residential customer of Dominion Energy could experience generation- and transmission-related costs increasing by an estimated $14 to $37 monthly\" by 2040 in constant dollars; it recommended a separate data center customer class.",
    figure: "+$14 to $37 a month by 2040, in 2024 dollars",
    source: { title: "JLARC, Data Centers in Virginia, Report 598, Dec. 9, 2024", url: "https://jlarc.virginia.gov/pdfs/reports/Rpt598.pdf", locator: "PDF pp. 9, 63 to 66", accessed: A }, verified: "primary",
  },
  {
    date: "2025-03-24", utility: "region", body: "General Assembly",
    text: "HB 2084 (Acts ch. 395) directed the SCC, by July 1, 2027, to determine whether Dominion's and Appalachian's customer classifications are reasonable and to consider new or separate classes.",
    figure: null,
    source: { title: "HB 2084 (2025), chapter 395", url: "https://lis.virginia.gov/bill-details/20251/HB2084", locator: null, accessed: A }, verified: "primary",
  },
  {
    date: "2025-06-03", utility: "region", body: "PJM's Independent Market Monitor",
    text: "The market monitor's analysis of the 2025/26 auction: \"data center load by itself resulted in an increase in the 2025/2026 BRA revenues of $9,332,103,858 or 174.3 percent\", of $14.69 billion in all.",
    figure: "$9.33 billion of the 2025/26 auction cost",
    source: { title: "Monitoring Analytics, Analysis of the 2025/2026 RPM Base Residual Auction, Part G, revised June 3, 2025", url: "https://www.monitoringanalytics.com/reports/Reports/2025/IMM_Analysis_of_the_20252026_RPM_Base_Residual_Auction_Part_G_20250603_Revised.pdf", locator: "PDF pp. 2 to 3", accessed: A }, verified: "primary",
  },
  {
    date: "2025-07-22", utility: "region", body: "PJM Interconnection",
    text: "The 2026/27 auction cleared at the cap, $329.17 per MW-day, for a total of $16.1 billion; PJM's release describes load growth \"driven largely by data center expansion, electrification and economic growth\".",
    figure: "$329.17 per MW-day, the cap; $16.1 billion",
    source: { title: "PJM, 2026/2027 Base Residual Auction Report and release, July 22, 2025", url: "https://www.pjm.com/-/media/DotCom/markets-ops/rpm/rpm-auction-info/2026-2027/2026-2027-bra-report.pdf", locator: "PDF p. 6", accessed: A }, verified: "primary",
  },
  {
    date: "2025-10-01", utility: "region", body: "PJM's Independent Market Monitor",
    text: "The market monitor: \"data center load growth is the primary reason for recent and expected capacity market conditions\"; it put the data center share of the 2026/27 auction at $7,271,197,971, or 82.1 percent, of $16.12 billion.",
    figure: "$7.27 billion of the 2026/27 auction cost",
    source: { title: "Monitoring Analytics, Analysis of the 2026/2027 RPM Base Residual Auction, Part A, Oct. 1, 2025", url: "https://www.monitoringanalytics.com/reports/Reports/2025/IMM_Analysis_of_the_20262027_RPM_Base_Residual_Auction_Part_A_20251001.pdf", locator: "PDF pp. 2 to 3", accessed: A }, verified: "primary",
  },
  {
    date: "2025-12-17", utility: "region", body: "PJM Interconnection",
    text: "The 2027/28 auction cleared at the cap, $333.44 per MW-day, and procured 6,516.6 MW less than the reliability requirement; PJM's release put the forecast peak about 5,250 MW higher than a year before, \"nearly 5,100 MW of that increase ... attributable to data center demand\", for a total of $16.4 billion.",
    figure: "$333.44 per MW-day, the cap; $16.4 billion",
    source: { title: "PJM, 2027/2028 Base Residual Auction Report and release, Dec. 17, 2025", url: "https://www.pjm.com/-/media/DotCom/markets-ops/rpm/rpm-auction-info/2027-2028/2027-2028-bra-report.pdf", locator: "PDF pp. 6 and 19", accessed: A }, verified: "primary",
  },
  {
    date: "2026-01-05", utility: "region", body: "PJM's Independent Market Monitor",
    text: "The market monitor put \"the increase in costs to other PJM customers in the 2027/2028 BRA as a result of data center demand\" at $6,497,653,512, and the three auctions together at $23,100,955,341.",
    figure: "$6.50 billion; $23.1 billion over three auctions",
    source: { title: "Monitoring Analytics, Analysis of the 2027/2028 RPM Base Residual Auction, Part A, Jan. 5, 2026", url: "https://www.monitoringanalytics.com/reports/Reports/2026/IMM_Analysis_of_the_20272028_RPM_Base_Residual_Auction_Part_A_20260105.pdf", locator: "PDF pp. 3 to 4", accessed: A }, verified: "primary",
  },
  {
    date: "2026-03-31", utility: "region", body: "General Assembly",
    text: "HB 1191 and SB 377 (Acts ch. 21) let cooperatives sign substation agreements with members of 20 MW or more, whose costs \"shall be excluded from the cooperative's general and base rates and shall not be recovered from any other ratepayer\".",
    figure: null,
    source: { title: "HB 1191 (2026), chapter 21", url: "https://lis.virginia.gov/bill-details/20261/HB1191", locator: null, accessed: A }, verified: "primary",
  },
  {
    date: "2026-05-14", utility: "region", body: "General Assembly",
    text: "SB 253 and HB 1393 (Acts ch. 1124 and 1123), effective July 1, 2026, direct the SCC in Dominion's biennial reviews to \"take all measures to reasonably ensure\" that the costs of customers of 25 MW or more at a 75% load factor \"are not being subsidized by other customers of the utility\", and let Dominion petition for a deferred-fuel financing order.",
    figure: null,
    source: { title: "SB 253 (2026), chapter 1124, as enrolled", url: "https://lis.blob.core.windows.net/files/1225739.PDF", locator: "enactments 3 to 5", accessed: A }, verified: "primary",
  },
  {
    date: "2026-10-30", utility: "region", body: "PJM's Independent Market Monitor",
    text: "The market monitor put the data center share of the 2028/29 auction at $6,267,819,123 and the four auctions together at $29,368,774,465.",
    figure: "$6.27 billion; $29.4 billion over four auctions",
    source: { title: "Monitoring Analytics, Analysis of the 2028/2029 RPM Base Residual Auction, Part A, Oct. 30, 2026", url: "https://www.monitoringanalytics.com/reports/Reports/2026/IMM_Analysis_of_the_20282029_RPM_Base_Residual_Auction_Part_A_20261030.pdf", locator: "PDF p. 4", accessed: A }, verified: "primary",
  },
];

// The lines for a service area, the region's included, oldest first; the
// public page leaves out what is not read from the publisher's own copy.
export function billRecordsFor(utility: BillUtility | null, publicOnly = false): BillRecord[] {
  return BILL_RECORDS
    .filter((r) => r.utility === "region" || r.utility === utility)
    .filter((r) => !publicOnly || r.verified === "primary")
    .sort((a, b) => a.date.localeCompare(b.date));
}
