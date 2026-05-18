#!/usr/bin/env node
// scripts/cleanup/corporate-structure-edges.js
//
// P6-T3 continuation: Add corporate-structure relationships
// (subsidiary_of, parent_of, owned_by, affiliated_with) for
// known corporate families now that dedup is complete.
//
// Uses well-known corporate hierarchies with verifiable source URLs.
// Idempotent — skips existing relationships.
//
// Run: node scripts/cleanup/corporate-structure-edges.js [--dry-run]

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

// Load .env.local
const envPath = path.resolve(__dirname, "..", "..", ".env.local");
if (fs.existsSync(envPath)) {
  for (const raw of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    if (!process.env[line.slice(0, eq).trim()])
      process.env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const DRY_RUN = process.argv.includes("--dry-run");

// Corporate structure edges to create.
// Each entry: [sourceNamePattern, targetNamePattern, relationship_type, description, source_url]
// Name patterns are case-insensitive ILIKE matches.
const EDGES = [
  // === DEFENSE ===
  // RTX (Raytheon Technologies) family
  ["Pratt & Whitney", "RTX", "subsidiary_of", "Pratt & Whitney is a subsidiary of RTX Corporation (formerly Raytheon Technologies)", "https://www.rtx.com/our-company/what-we-do/pratt-whitney"],
  ["Raytheon", "RTX", "subsidiary_of", "Raytheon is a subsidiary of RTX Corporation", "https://www.rtx.com/our-company/what-we-do/raytheon"],
  ["Collins Aerospace", "RTX", "subsidiary_of", "Collins Aerospace is a subsidiary of RTX Corporation", "https://www.rtx.com/our-company/what-we-do/collins-aerospace"],

  // Lockheed Martin family
  ["Sikorsky", "Lockheed Martin", "subsidiary_of", "Sikorsky Aircraft is a subsidiary of Lockheed Martin, acquired in 2015", "https://www.lockheedmartin.com/en-us/capabilities/sikorsky.html"],

  // General Dynamics family
  ["Gulfstream", "General Dynamics", "subsidiary_of", "Gulfstream Aerospace is a subsidiary of General Dynamics", "https://www.gd.com/our-businesses/aerospace"],
  ["Bath Iron Works", "General Dynamics", "subsidiary_of", "Bath Iron Works is a subsidiary of General Dynamics", "https://www.gd.com/our-businesses/marine-systems"],
  ["NASSCO", "General Dynamics", "subsidiary_of", "NASSCO is a subsidiary of General Dynamics", "https://www.gd.com/our-businesses/marine-systems"],
  ["Electric Boat", "General Dynamics", "subsidiary_of", "Electric Boat is a subsidiary of General Dynamics", "https://www.gd.com/our-businesses/marine-systems"],

  // L3Harris
  ["L3 Technologies", "L3Harris", "subsidiary_of", "L3 Technologies merged with Harris Corporation to form L3Harris Technologies in 2019", "https://www.l3harris.com/about"],

  // Northrop Grumman family
  ["Orbital ATK", "Northrop Grumman", "subsidiary_of", "Orbital ATK was acquired by Northrop Grumman in 2018", "https://www.northropgrumman.com/who-we-are/our-history"],

  // Boeing family
  ["Boeing Defense", "Boeing", "subsidiary_of", "Boeing Defense, Space & Security is a division of The Boeing Company", "https://www.boeing.com/defense"],
  ["McDonnell Douglas", "Boeing", "subsidiary_of", "McDonnell Douglas merged with Boeing in 1997", "https://www.boeing.com/company/general-info"],

  // === TECH ===
  // Alphabet/Google family
  ["YouTube", "Alphabet", "subsidiary_of", "YouTube is a subsidiary of Alphabet Inc. via Google", "https://abc.xyz/investor/"],
  ["DeepMind", "Alphabet", "subsidiary_of", "DeepMind is a subsidiary of Alphabet Inc.", "https://abc.xyz/investor/"],
  ["Waymo", "Alphabet", "subsidiary_of", "Waymo is a subsidiary of Alphabet Inc.", "https://abc.xyz/investor/"],
  ["Verily", "Alphabet", "subsidiary_of", "Verily Life Sciences is a subsidiary of Alphabet Inc.", "https://abc.xyz/investor/"],
  ["Google", "Alphabet", "subsidiary_of", "Google LLC is a subsidiary of Alphabet Inc.", "https://abc.xyz/investor/"],

  // Meta family
  ["Instagram", "Meta", "subsidiary_of", "Instagram is owned by Meta Platforms Inc.", "https://investor.fb.com/investor-relations/default.aspx"],
  ["WhatsApp", "Meta", "subsidiary_of", "WhatsApp is owned by Meta Platforms Inc.", "https://investor.fb.com/investor-relations/default.aspx"],

  // Amazon family
  ["Amazon Web Services", "Amazon", "subsidiary_of", "AWS is a subsidiary of Amazon.com Inc.", "https://ir.aboutamazon.com/overview/default.aspx"],
  ["Whole Foods", "Amazon", "subsidiary_of", "Whole Foods Market is a subsidiary of Amazon, acquired in 2017", "https://ir.aboutamazon.com/overview/default.aspx"],
  ["Ring", "Amazon", "subsidiary_of", "Ring is a subsidiary of Amazon", "https://ir.aboutamazon.com/overview/default.aspx"],
  ["Twitch", "Amazon", "subsidiary_of", "Twitch is a subsidiary of Amazon", "https://ir.aboutamazon.com/overview/default.aspx"],

  // Microsoft family
  ["LinkedIn", "Microsoft", "subsidiary_of", "LinkedIn is a subsidiary of Microsoft, acquired in 2016", "https://www.microsoft.com/en-us/investor"],
  ["GitHub", "Microsoft", "subsidiary_of", "GitHub is a subsidiary of Microsoft, acquired in 2018", "https://www.microsoft.com/en-us/investor"],
  ["Activision Blizzard", "Microsoft", "subsidiary_of", "Activision Blizzard is a subsidiary of Microsoft, acquired in 2023", "https://www.microsoft.com/en-us/investor"],

  // Apple — no major publicly traded subsidiaries to add

  // === CRYPTO ===
  // Ripple family
  ["Ripple Labs", "Ripple", "affiliated_with", "Ripple Labs is affiliated with Ripple", "https://ripple.com/company"],

  // === PHARMA ===
  // Johnson & Johnson family
  ["Janssen", "Johnson & Johnson", "subsidiary_of", "Janssen Pharmaceuticals is a subsidiary of Johnson & Johnson", "https://www.jnj.com/innovative-medicine"],

  // AbbVie
  ["Allergan", "AbbVie", "subsidiary_of", "Allergan is a subsidiary of AbbVie, acquired in 2020", "https://www.abbvie.com/who-we-are.html"],

  // Pfizer family
  ["Wyeth", "Pfizer", "subsidiary_of", "Wyeth was acquired by Pfizer in 2009", "https://www.pfizer.com/about"],

  // Merck family
  ["MSD", "Merck", "affiliated_with", "MSD (Merck Sharp & Dohme) is the international name for Merck & Co.", "https://www.merck.com/company-overview/"],

  // === ENERGY ===
  // ExxonMobil family
  ["XTO Energy", "ExxonMobil", "subsidiary_of", "XTO Energy is a subsidiary of ExxonMobil", "https://corporate.exxonmobil.com/who-we-are"],
  ["Imperial Oil", "ExxonMobil", "subsidiary_of", "Imperial Oil is majority-owned by ExxonMobil", "https://corporate.exxonmobil.com/who-we-are"],

  // Chevron family
  ["Texaco", "Chevron", "subsidiary_of", "Texaco is a subsidiary of Chevron Corporation", "https://www.chevron.com/who-we-are"],

  // ConocoPhillips — spun off from Phillips 66

  // === FINANCE ===
  // JPMorgan Chase family
  ["Chase", "JPMorgan Chase", "subsidiary_of", "Chase is the consumer banking brand of JPMorgan Chase", "https://www.jpmorganchase.com/about"],

  // Berkshire Hathaway family
  ["GEICO", "Berkshire Hathaway", "subsidiary_of", "GEICO is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],

  // Goldman Sachs — no major subsidiaries in our DB likely

  // === INSURANCE ===
  // UnitedHealth Group
  ["Optum", "UnitedHealth", "subsidiary_of", "Optum is a subsidiary of UnitedHealth Group", "https://www.unitedhealthgroup.com/businesses.html"],
  ["UnitedHealthcare", "UnitedHealth", "subsidiary_of", "UnitedHealthcare is a subsidiary of UnitedHealth Group", "https://www.unitedhealthgroup.com/businesses.html"],

  // CVS Health
  ["Aetna", "CVS Health", "subsidiary_of", "Aetna is a subsidiary of CVS Health, acquired in 2018", "https://www.cvshealth.com/about/our-strategy"],

  // Cigna / The Cigna Group
  ["Express Scripts", "Cigna", "subsidiary_of", "Express Scripts is a subsidiary of The Cigna Group", "https://www.thecignagroup.com/about-us"],

  // === TELECOM ===
  // AT&T — already has WarnerMedia spun off

  // Comcast family
  ["NBCUniversal", "Comcast", "subsidiary_of", "NBCUniversal is a subsidiary of Comcast Corporation", "https://www.cmcsa.com/about-comcast"],

  // === RETAIL ===
  // Walmart — Sam's Club
  ["Sam's Club", "Walmart", "subsidiary_of", "Sam's Club is a division of Walmart Inc.", "https://corporate.walmart.com/about"],

  // === MORE DEFENSE ===
  // Huntington Ingalls family
  ["Newport News Shipbuilding", "Huntington Ingalls", "subsidiary_of", "Newport News Shipbuilding is a division of Huntington Ingalls Industries", "https://huntingtoningalls.com/who-we-are/"],
  ["Ingalls Shipbuilding", "Huntington Ingalls", "subsidiary_of", "Ingalls Shipbuilding is a division of Huntington Ingalls Industries", "https://huntingtoningalls.com/who-we-are/"],

  // Leidos family
  ["Dynetics", "Leidos", "subsidiary_of", "Dynetics is a subsidiary of Leidos, acquired in 2020", "https://www.leidos.com/company/about"],

  // Booz Allen Hamilton
  ["Booz Allen", "Booz Allen Hamilton", "affiliated_with", "Booz Allen is the common name for Booz Allen Hamilton", "https://www.boozallen.com/about.html"],

  // === MORE TECH ===
  // Oracle family
  ["Cerner", "Oracle", "subsidiary_of", "Cerner was acquired by Oracle in 2022", "https://www.oracle.com/corporate/acquisitions/cerner/"],
  ["NetSuite", "Oracle", "subsidiary_of", "NetSuite is a subsidiary of Oracle, acquired in 2016", "https://www.oracle.com/corporate/acquisitions/netsuite/"],

  // Salesforce family
  ["Slack Technologies", "Salesforce", "subsidiary_of", "Slack was acquired by Salesforce in 2021", "https://www.salesforce.com/news/stories/salesforce-completes-acquisition-of-slack/"],
  ["Tableau", "Salesforce", "subsidiary_of", "Tableau was acquired by Salesforce in 2019", "https://www.salesforce.com/news/stories/salesforce-completes-acquisition-of-tableau/"],
  ["MuleSoft", "Salesforce", "subsidiary_of", "MuleSoft was acquired by Salesforce in 2018", "https://www.salesforce.com/news/stories/salesforce-completes-acquisition-of-mulesoft/"],

  // Cisco family
  ["Splunk", "Cisco", "subsidiary_of", "Splunk was acquired by Cisco in 2024", "https://newsroom.cisco.com/c/r/newsroom/en/us/a/y2024/m03/cisco-completes-acquisition-of-splunk.html"],

  // Broadcom family
  ["VMware", "Broadcom", "subsidiary_of", "VMware was acquired by Broadcom in 2023", "https://www.broadcom.com/company/news/financial-releases/60271"],
  ["Symantec", "Broadcom", "subsidiary_of", "Symantec Enterprise Security was acquired by Broadcom in 2019", "https://www.broadcom.com/products/cybersecurity"],
  ["CA Technologies", "Broadcom", "subsidiary_of", "CA Technologies was acquired by Broadcom in 2018", "https://www.broadcom.com/company/about-us"],

  // Intel family
  ["Mobileye", "Intel", "subsidiary_of", "Mobileye is majority-owned by Intel", "https://www.intel.com/content/www/us/en/newsroom/news/mobileye-ipo.html"],
  ["Altera", "Intel", "subsidiary_of", "Altera was acquired by Intel in 2015", "https://www.intel.com/content/www/us/en/products/details/fpga.html"],

  // IBM family
  ["Red Hat", "IBM", "subsidiary_of", "Red Hat was acquired by IBM in 2019", "https://www.ibm.com/products/red-hat"],

  // Dell family
  ["SecureWorks", "Dell", "subsidiary_of", "SecureWorks is a subsidiary of Dell Technologies", "https://ir.dell.com/"],

  // HP split
  ["HP Inc", "Hewlett-Packard", "affiliated_with", "HP Inc was spun off from Hewlett-Packard in 2015", "https://www.hp.com/us-en/hp-information.html"],
  ["Hewlett Packard Enterprise", "Hewlett-Packard", "affiliated_with", "HPE was spun off from Hewlett-Packard in 2015", "https://www.hpe.com/us/en/about.html"],

  // NVIDIA family
  ["Mellanox", "NVIDIA", "subsidiary_of", "Mellanox was acquired by NVIDIA in 2020", "https://nvidianews.nvidia.com/news/nvidia-completes-acquisition-of-mellanox"],

  // === MORE PHARMA ===
  // Roche family
  ["Genentech", "Roche", "subsidiary_of", "Genentech is a subsidiary of Roche Group", "https://www.roche.com/about/organisation"],

  // Novartis family
  ["Sandoz", "Novartis", "affiliated_with", "Sandoz was spun off from Novartis in 2023", "https://www.novartis.com/news/media-releases/novartis-completes-100-spin-sandoz"],

  // Sanofi family
  ["Genzyme", "Sanofi", "subsidiary_of", "Genzyme is a subsidiary of Sanofi, acquired in 2011", "https://www.sanofi.com/en/about-us"],

  // Bristol-Myers Squibb family
  ["Celgene", "Bristol-Myers Squibb", "subsidiary_of", "Celgene was acquired by Bristol-Myers Squibb in 2019", "https://www.bms.com/about-us/our-company/our-history.html"],

  // Amgen family
  ["Horizon Therapeutics", "Amgen", "subsidiary_of", "Horizon Therapeutics was acquired by Amgen in 2023", "https://www.amgen.com/newsroom/press-releases/2023/10/amgen-completes-acquisition-of-horizon-therapeutics"],

  // AstraZeneca family
  ["Alexion", "AstraZeneca", "subsidiary_of", "Alexion Pharmaceuticals was acquired by AstraZeneca in 2021", "https://www.astrazeneca.com/media-centre/press-releases/2021/astrazeneca-completes-acquisition-of-alexion.html"],

  // === MORE ENERGY ===
  // Shell family
  ["BG Group", "Shell", "subsidiary_of", "BG Group was acquired by Shell in 2016", "https://www.shell.com/about-us/who-we-are.html"],

  // BP family
  ["Amoco", "BP", "subsidiary_of", "Amoco merged with BP in 1998", "https://www.bp.com/en/global/corporate/who-we-are/our-history.html"],
  ["ARCO", "BP", "subsidiary_of", "Atlantic Richfield Company (ARCO) was acquired by BP in 2000", "https://www.bp.com/en/global/corporate/who-we-are/our-history.html"],

  // Halliburton family
  ["Kellogg Brown & Root", "Halliburton", "affiliated_with", "KBR was a former subsidiary of Halliburton, spun off in 2007", "https://www.halliburton.com/en/about-us"],

  // Baker Hughes / GE
  ["Baker Hughes", "GE", "affiliated_with", "Baker Hughes was formerly a GE company (BHGE), now independent", "https://www.bakerhughes.com/company/about-us"],

  // Phillips 66 / ConocoPhillips
  ["Phillips 66", "ConocoPhillips", "affiliated_with", "Phillips 66 was spun off from ConocoPhillips in 2012", "https://www.phillips66.com/about/"],

  // Marathon family
  ["Marathon Oil", "Marathon Petroleum", "affiliated_with", "Marathon Oil and Marathon Petroleum separated in 2011", "https://www.marathonpetroleum.com/About/"],
  ["Speedway", "Marathon Petroleum", "subsidiary_of", "Speedway was a subsidiary of Marathon Petroleum until sold to 7-Eleven in 2021", "https://www.marathonpetroleum.com/About/"],

  // === MORE FINANCE ===
  // Citigroup family
  ["Citibank", "Citigroup", "subsidiary_of", "Citibank is the consumer banking subsidiary of Citigroup", "https://www.citigroup.com/global/about-us"],
  ["Smith Barney", "Citigroup", "affiliated_with", "Smith Barney was a Citigroup division, now part of Morgan Stanley Wealth Management", "https://www.citigroup.com/global/about-us"],

  // Morgan Stanley family
  ["E*TRADE", "Morgan Stanley", "subsidiary_of", "E*TRADE was acquired by Morgan Stanley in 2020", "https://www.morganstanley.com/about-us-ir"],

  // Bank of America family
  ["Merrill Lynch", "Bank of America", "subsidiary_of", "Merrill Lynch is a subsidiary of Bank of America, acquired in 2009", "https://investor.bankofamerica.com/"],
  ["Merrill", "Bank of America", "subsidiary_of", "Merrill (formerly Merrill Lynch) is a subsidiary of Bank of America", "https://investor.bankofamerica.com/"],

  // Wells Fargo
  ["Wachovia", "Wells Fargo", "subsidiary_of", "Wachovia was acquired by Wells Fargo in 2008", "https://www.wellsfargo.com/about/corporate/"],

  // Charles Schwab family
  ["TD Ameritrade", "Charles Schwab", "subsidiary_of", "TD Ameritrade was acquired by Charles Schwab in 2020", "https://www.aboutschwab.com/"],

  // Capital One family
  ["Discover Financial", "Capital One", "affiliated_with", "Capital One announced acquisition of Discover Financial in 2024", "https://www.capitalone.com/about/newsroom/capital-one-and-discover-financial-services/"],

  // Private equity
  ["Blackstone Real Estate", "Blackstone", "subsidiary_of", "Blackstone Real Estate is a division of Blackstone Inc.", "https://www.blackstone.com/our-businesses/"],

  // Berkshire Hathaway additional subsidiaries
  ["Dairy Queen", "Berkshire Hathaway", "subsidiary_of", "Dairy Queen is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["Duracell", "Berkshire Hathaway", "subsidiary_of", "Duracell is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["Fruit of the Loom", "Berkshire Hathaway", "subsidiary_of", "Fruit of the Loom is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["See's Candies", "Berkshire Hathaway", "subsidiary_of", "See's Candies is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["Burlington Northern Santa Fe", "Berkshire Hathaway", "subsidiary_of", "BNSF Railway is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["Precision Castparts", "Berkshire Hathaway", "subsidiary_of", "Precision Castparts is a subsidiary of Berkshire Hathaway, acquired in 2016", "https://www.berkshirehathaway.com/subs/sublinks.html"],
  ["General Re", "Berkshire Hathaway", "subsidiary_of", "General Re is a subsidiary of Berkshire Hathaway", "https://www.berkshirehathaway.com/subs/sublinks.html"],

  // === MORE INSURANCE ===
  // Elevance Health (formerly Anthem)
  ["Anthem", "Elevance Health", "affiliated_with", "Anthem Inc. rebranded as Elevance Health in 2022", "https://www.elevancehealth.com/who-we-are"],
  ["Carelon", "Elevance Health", "subsidiary_of", "Carelon is a subsidiary of Elevance Health", "https://www.elevancehealth.com/who-we-are"],

  // Humana family
  ["Kindred Healthcare", "Humana", "affiliated_with", "Humana partnered with TPG and Welsh Carson to acquire Kindred in 2018", "https://press.humana.com/"],

  // === MORE TELECOM/MEDIA ===
  // AT&T
  ["DirecTV", "AT&T", "affiliated_with", "DirecTV was spun off from AT&T in 2021", "https://about.att.com/story/2021/directv.html"],
  ["WarnerMedia", "AT&T", "affiliated_with", "WarnerMedia was spun off from AT&T and merged with Discovery in 2022", "https://about.att.com/story/2022/warnermedia-discovery-702.html"],

  // Verizon family
  ["Yahoo", "Verizon", "affiliated_with", "Verizon sold Yahoo (via Verizon Media) to Apollo in 2021", "https://www.verizon.com/about/news/verizon-media-and-apollo-complete-transaction"],
  ["AOL", "Verizon", "affiliated_with", "AOL was acquired by Verizon in 2015, later sold as part of Verizon Media", "https://www.verizon.com/about/our-company"],

  // T-Mobile family
  ["Sprint", "T-Mobile", "subsidiary_of", "Sprint merged with T-Mobile in 2020", "https://www.t-mobile.com/news/press/t-mobile-sprint-merger-complete"],
  ["Metro by T-Mobile", "T-Mobile", "subsidiary_of", "Metro by T-Mobile (formerly MetroPCS) is a subsidiary of T-Mobile", "https://www.t-mobile.com/brand/metro-by-t-mobile"],

  // Charter Communications
  ["Spectrum", "Charter Communications", "subsidiary_of", "Spectrum is the consumer brand of Charter Communications", "https://corporate.charter.com/about-charter"],

  // Walt Disney Company
  ["ESPN", "Walt Disney", "subsidiary_of", "ESPN is owned by The Walt Disney Company", "https://thewaltdisneycompany.com/about/"],
  ["Hulu", "Walt Disney", "subsidiary_of", "Hulu is owned by The Walt Disney Company", "https://thewaltdisneycompany.com/about/"],
  ["20th Century Studios", "Walt Disney", "subsidiary_of", "20th Century Studios (formerly Fox) is owned by Disney, acquired in 2019", "https://thewaltdisneycompany.com/about/"],
  ["ABC", "Walt Disney", "subsidiary_of", "ABC is owned by The Walt Disney Company", "https://thewaltdisneycompany.com/about/"],

  // Fox Corporation
  ["Fox News", "Fox Corporation", "subsidiary_of", "Fox News is a division of Fox Corporation", "https://www.foxcorporation.com/businesses/"],
  ["Fox Business", "Fox Corporation", "subsidiary_of", "Fox Business Network is a division of Fox Corporation", "https://www.foxcorporation.com/businesses/"],

  // === MORE RETAIL ===
  // Amazon additional
  ["MGM", "Amazon", "subsidiary_of", "MGM Studios was acquired by Amazon in 2022", "https://press.aboutamazon.com/2022/3/amazon-and-mgm"],
  ["Zappos", "Amazon", "subsidiary_of", "Zappos is a subsidiary of Amazon, acquired in 2009", "https://ir.aboutamazon.com/overview/default.aspx"],

  // Kroger family
  ["Harris Teeter", "Kroger", "subsidiary_of", "Harris Teeter is a subsidiary of The Kroger Co.", "https://www.thekrogerco.com/about-kroger/our-business/"],
  ["Fred Meyer", "Kroger", "subsidiary_of", "Fred Meyer is a subsidiary of The Kroger Co.", "https://www.thekrogerco.com/about-kroger/our-business/"],

  // === FOOD & AGRICULTURE ===
  // PepsiCo family
  ["Frito-Lay", "PepsiCo", "subsidiary_of", "Frito-Lay is a subsidiary of PepsiCo", "https://www.pepsico.com/our-stories/story/frito-lay"],
  ["Quaker Oats", "PepsiCo", "subsidiary_of", "Quaker Oats is a subsidiary of PepsiCo", "https://www.pepsico.com/our-brands"],

  // Coca-Cola family
  ["Coca-Cola Bottling", "Coca-Cola", "affiliated_with", "Coca-Cola Consolidated and other bottlers are affiliated with The Coca-Cola Company", "https://www.coca-colacompany.com/about-us"],

  // Archer Daniels Midland
  ["ADM", "Archer Daniels Midland", "affiliated_with", "ADM is the common abbreviation for Archer Daniels Midland Company", "https://www.adm.com/en-us/about/"],

  // Tyson Foods family
  ["Hillshire Brands", "Tyson Foods", "subsidiary_of", "Hillshire Brands (Sara Lee Foods) was acquired by Tyson in 2014", "https://www.tysonfoods.com/who-we-are"],

  // === TRANSPORTATION ===
  // FedEx family
  ["FedEx Ground", "FedEx", "subsidiary_of", "FedEx Ground is a subsidiary of FedEx Corporation", "https://www.fedex.com/en-us/about.html"],
  ["FedEx Freight", "FedEx", "subsidiary_of", "FedEx Freight is a subsidiary of FedEx Corporation", "https://www.fedex.com/en-us/about.html"],

  // UPS family — no major separate entities in our DB

  // === HEALTHCARE ===
  // HCA Healthcare
  ["HealthONE", "HCA Healthcare", "subsidiary_of", "HealthONE is part of HCA Healthcare", "https://hcahealthcare.com/about/"],

  // Centene family
  ["WellCare", "Centene", "subsidiary_of", "WellCare was acquired by Centene in 2020", "https://www.centene.com/who-we-are.html"],

  // Molina Healthcare — no major subsidiaries

  // === AUTOMOTIVE ===
  // General Motors family
  ["Cruise", "General Motors", "subsidiary_of", "Cruise is a subsidiary of General Motors", "https://www.gm.com/company/cruise"],
  ["OnStar", "General Motors", "subsidiary_of", "OnStar is a subsidiary of General Motors", "https://www.gm.com/stories/onstar"],

  // Ford family
  ["Lincoln", "Ford", "subsidiary_of", "Lincoln Motor Company is a division of Ford Motor Company", "https://corporate.ford.com/about.html"],

  // === PRIVATE EQUITY ===
  // Blackstone
  ["Hilton", "Blackstone", "invested_in", "Blackstone acquired Hilton Hotels in 2007 for $26B, took it public in 2013", "https://www.blackstone.com/our-businesses/private-equity/"],
  ["Refinitiv", "Blackstone", "invested_in", "Blackstone led consortium that acquired Refinitiv (now part of LSEG)", "https://www.blackstone.com/news/press/blackstone-acquires-majority-stake-in-financial-risk-business/"],

  // KKR
  ["Envision Healthcare", "KKR", "owned_by", "Envision Healthcare was acquired by KKR in 2018", "https://www.kkr.com/businesses/private-equity"],
  ["Academy Sports", "KKR", "invested_in", "KKR acquired Academy Sports + Outdoors in 2011", "https://www.kkr.com/businesses/private-equity"],

  // Carlyle Group
  ["Booz Allen", "Carlyle Group", "invested_in", "Carlyle Group acquired Booz Allen Hamilton's government consulting business in 2008", "https://www.carlyle.com/about-carlyle"],
  ["ManTech", "Carlyle Group", "owned_by", "Carlyle acquired ManTech International in 2022 for $4.2B", "https://www.carlyle.com/media-room/news-release-archive/carlyle-completes-acquisition-mantech-international"],

  // Apollo Global Management
  ["Yahoo", "Apollo Global Management", "invested_in", "Apollo and other investors funded Yahoo's post-Verizon independence", "https://www.apollo.com/our-business/private-equity"],

  // === MORE MEDIA ===
  // Comcast / NBCUniversal
  ["NBCUniversal", "Comcast", "subsidiary_of", "NBCUniversal is a subsidiary of Comcast Corporation", "https://corporate.comcast.com/company/nbcuniversal"],
  ["CNBC", "NBCUniversal", "subsidiary_of", "CNBC is a division of NBCUniversal", "https://www.nbcuniversal.com/brands"],
  ["MSNBC", "NBCUniversal", "subsidiary_of", "MSNBC is a division of NBCUniversal", "https://www.nbcuniversal.com/brands"],
  ["Universal Pictures", "NBCUniversal", "subsidiary_of", "Universal Pictures is a division of NBCUniversal", "https://www.nbcuniversal.com/brands"],

  // Paramount / Viacom
  ["CBS", "Paramount", "subsidiary_of", "CBS is a subsidiary of Paramount Global (formerly ViacomCBS)", "https://www.paramount.com/brands"],
  ["Paramount Pictures", "Paramount", "subsidiary_of", "Paramount Pictures is a division of Paramount Global", "https://www.paramount.com/brands"],
  ["Showtime", "Paramount", "subsidiary_of", "Showtime is a division of Paramount Global", "https://www.paramount.com/brands"],
  ["BET", "Paramount", "subsidiary_of", "BET Networks is a subsidiary of Paramount Global", "https://www.paramount.com/brands"],

  // News Corp (distinct from Fox Corporation)
  ["Wall Street Journal", "News Corp", "subsidiary_of", "The Wall Street Journal is published by Dow Jones, a subsidiary of News Corp", "https://newscorp.com/businesses/"],
  ["Dow Jones", "News Corp", "subsidiary_of", "Dow Jones & Company is a subsidiary of News Corp", "https://newscorp.com/businesses/"],
  ["HarperCollins", "News Corp", "subsidiary_of", "HarperCollins Publishers is a subsidiary of News Corp", "https://newscorp.com/businesses/"],

  // === MORE TECH SUBSIDIARIES ===
  // Alphabet/Google deeper
  ["YouTube", "Alphabet", "subsidiary_of", "YouTube is a subsidiary of Alphabet Inc via Google", "https://abc.xyz/about/"],
  ["Waymo", "Alphabet", "subsidiary_of", "Waymo is a subsidiary of Alphabet Inc", "https://abc.xyz/about/"],
  ["DeepMind", "Alphabet", "subsidiary_of", "DeepMind is a subsidiary of Alphabet Inc", "https://abc.xyz/about/"],
  ["Verily", "Alphabet", "subsidiary_of", "Verily Life Sciences is a subsidiary of Alphabet Inc", "https://abc.xyz/about/"],

  // Amazon deeper
  ["Whole Foods", "Amazon", "subsidiary_of", "Whole Foods Market is a subsidiary of Amazon, acquired in 2017", "https://press.aboutamazon.com/news-releases/news-release-details/amazoncom-inc-announces-completion-whole-foods-market-acquisition"],
  ["Ring", "Amazon", "subsidiary_of", "Ring is a subsidiary of Amazon, acquired in 2018", "https://ir.aboutamazon.com/overview/default.aspx"],
  ["Twitch", "Amazon", "subsidiary_of", "Twitch is a subsidiary of Amazon, acquired in 2014", "https://ir.aboutamazon.com/overview/default.aspx"],
  ["AWS", "Amazon", "subsidiary_of", "Amazon Web Services is a subsidiary of Amazon", "https://aws.amazon.com/about-aws/"],

  // Meta deeper
  ["Instagram", "Meta Platforms", "subsidiary_of", "Instagram is a subsidiary of Meta Platforms, acquired in 2012", "https://about.meta.com/technologies/"],
  ["WhatsApp", "Meta Platforms", "subsidiary_of", "WhatsApp is a subsidiary of Meta Platforms, acquired in 2014", "https://about.meta.com/technologies/"],

  // Microsoft deeper
  ["LinkedIn", "Microsoft", "subsidiary_of", "LinkedIn is a subsidiary of Microsoft, acquired in 2016", "https://news.microsoft.com/2016/12/08/microsoft-completes-acquisition-of-linkedin/"],
  ["GitHub", "Microsoft", "subsidiary_of", "GitHub is a subsidiary of Microsoft, acquired in 2018", "https://news.microsoft.com/2018/10/26/microsoft-completes-github-acquisition/"],
  ["Activision Blizzard", "Microsoft", "subsidiary_of", "Activision Blizzard is a subsidiary of Microsoft, acquired in 2023", "https://news.microsoft.com/2023/10/13/microsoft-completes-acquisition-of-activision-blizzard/"],

  // === MORE PHARMA ===
  // Johnson & Johnson / Kenvue split
  ["Janssen", "Johnson & Johnson", "subsidiary_of", "Janssen Pharmaceutical Companies is a subsidiary of Johnson & Johnson", "https://www.jnj.com/innovative-medicine"],
  ["Kenvue", "Johnson & Johnson", "subsidiary_of", "Kenvue was spun off from Johnson & Johnson in 2023 (J&J retains ~10% stake)", "https://www.investor.jnj.com/annual-meeting-materials/2023-proxy-statement"],

  // Bayer / Monsanto
  ["Monsanto", "Bayer", "subsidiary_of", "Monsanto was acquired by Bayer in 2018 for $63B", "https://www.bayer.com/en/agriculture"],

  // Abbott / AbbVie
  ["AbbVie", "Abbott", "affiliated_with", "AbbVie was spun off from Abbott Laboratories in 2013", "https://www.abbvie.com/who-we-are/our-history.html"],

  // === MORE INSURANCE / HEALTH ===
  // CVS Health / Aetna
  ["Aetna", "CVS Health", "subsidiary_of", "Aetna was acquired by CVS Health in 2018 for $69B", "https://www.cvshealth.com/about/our-strategy"],
  ["Caremark", "CVS Health", "subsidiary_of", "CVS Caremark is a subsidiary of CVS Health", "https://www.cvshealth.com/about/our-strategy"],

  // Cigna / Express Scripts
  ["Express Scripts", "Cigna", "subsidiary_of", "Express Scripts was acquired by Cigna in 2018", "https://www.thecignagroup.com/about-us"],

  // === MORE FINANCE ===
  // State Street
  ["State Street Global Advisors", "State Street", "subsidiary_of", "State Street Global Advisors is the investment management division of State Street Corporation", "https://www.statestreet.com/us/en/institutional-investor"],

  // BNY Mellon
  ["Pershing", "BNY Mellon", "subsidiary_of", "Pershing is a BNY Mellon company providing clearing and custody", "https://www.bnymellon.com/us/en/about-us.html"],

  // Visa / Mastercard — these are independent, no subs in our DB likely

  // === MORE ENERGY ===
  // NextEra Energy
  ["Florida Power & Light", "NextEra Energy", "subsidiary_of", "Florida Power & Light is a subsidiary of NextEra Energy", "https://www.nexteraenergy.com/company.html"],

  // Dominion Energy
  ["Dominion Energy Virginia", "Dominion Energy", "subsidiary_of", "Dominion Energy Virginia is a subsidiary of Dominion Energy Inc", "https://www.dominionenergy.com/our-company"],

  // Southern Company family
  ["Georgia Power", "Southern Company", "subsidiary_of", "Georgia Power is a subsidiary of Southern Company", "https://www.southerncompany.com/about/our-companies.html"],
  ["Alabama Power", "Southern Company", "subsidiary_of", "Alabama Power is a subsidiary of Southern Company", "https://www.southerncompany.com/about/our-companies.html"],
  ["Mississippi Power", "Southern Company", "subsidiary_of", "Mississippi Power is a subsidiary of Southern Company", "https://www.southerncompany.com/about/our-companies.html"],

  // === MORE DEFENSE ===
  // Textron
  ["Bell", "Textron", "subsidiary_of", "Bell (formerly Bell Helicopter) is a subsidiary of Textron Inc", "https://www.textron.com/About/Businesses"],
  ["Textron Aviation", "Textron", "subsidiary_of", "Textron Aviation (Cessna, Beechcraft) is a subsidiary of Textron Inc", "https://www.textron.com/About/Businesses"],
  ["Textron Systems", "Textron", "subsidiary_of", "Textron Systems is a subsidiary of Textron Inc", "https://www.textron.com/About/Businesses"],

  // SAIC
  ["Unison Technologies", "SAIC", "subsidiary_of", "Unison Technologies was acquired by SAIC", "https://www.saic.com/who-we-are"],

  // General Electric (now GE Aerospace + GE Vernova)
  ["GE Aerospace", "General Electric", "subsidiary_of", "GE Aerospace is the aviation business of General Electric, spun off in 2024", "https://www.geaerospace.com/company"],
  ["GE Vernova", "General Electric", "subsidiary_of", "GE Vernova is the energy business of General Electric, spun off in 2024", "https://www.gevernova.com/about-us"],

  // === CONGLOMERATES ===
  // 3M
  ["Solventum", "3M", "subsidiary_of", "Solventum (Health Care business) was spun off from 3M in 2024", "https://news.3m.com/2024-04-01-3M-Completes-Spin-Off-of-Solventum"],

  // Honeywell
  ["Honeywell Aerospace", "Honeywell", "subsidiary_of", "Honeywell Aerospace Technologies is a business unit of Honeywell International", "https://www.honeywell.com/us/en/company/about-us"],
];

async function findEntity(namePattern) {
  // Try exact match first
  const { data: exact } = await supabase
    .from("entities")
    .select("id, name, type")
    .ilike("name", `%${namePattern}%`)
    .limit(5);

  if (!exact || exact.length === 0) return null;

  // Prefer organization/pac over person
  const org = exact.find(e => e.type === "organization" || e.type === "pac");
  return org || exact[0];
}

async function createEdge(source, target, relType, description, sourceUrl) {
  // Check if already exists
  const { data: existing } = await supabase
    .from("relationships")
    .select("id")
    .eq("source_entity_id", source.id)
    .eq("target_entity_id", target.id)
    .eq("relationship_type", relType)
    .limit(1)
    .maybeSingle();

  if (existing) return "skipped";

  if (DRY_RUN) return "dry";

  const { error } = await supabase.from("relationships").insert({
    source_entity_id: source.id,
    target_entity_id: target.id,
    relationship_type: relType,
    description,
    source_url: sourceUrl,
  });

  if (error) {
    console.error(`    ERROR: ${error.message}`);
    return "error";
  }
  return "created";
}

async function main() {
  console.log("=== Corporate Structure Edges (P6-T3) ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  let created = 0, skipped = 0, notFound = 0, errors = 0;

  for (const [srcPattern, tgtPattern, relType, desc, url] of EDGES) {
    const source = await findEntity(srcPattern);
    const target = await findEntity(tgtPattern);

    if (!source) {
      console.log(`  SKIP: "${srcPattern}" not found in database`);
      notFound++;
      continue;
    }
    if (!target) {
      console.log(`  SKIP: "${tgtPattern}" not found in database`);
      notFound++;
      continue;
    }

    const result = await createEdge(source, target, relType, desc, url);
    if (result === "created" || result === "dry") {
      console.log(`  ${result === "dry" ? "[DRY] " : ""}${source.name} ${relType} ${target.name}`);
      created++;
    } else if (result === "skipped") {
      skipped++;
    } else {
      errors++;
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`  Created: ${created}`);
  console.log(`  Skipped (already exist): ${skipped}`);
  console.log(`  Not found in DB: ${notFound}`);
  console.log(`  Errors: ${errors}`);
  if (DRY_RUN) console.log("  (DRY RUN — nothing was written)");
}

main().catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
