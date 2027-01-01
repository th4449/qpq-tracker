-- 014_sector_scrub.sql
-- The LDA all-sectors and regulations.gov ingestion scripts had been tagging
-- thousands of entities with sector tags they did not actually belong to.
-- AARP, AFL-CIO, Adobe Systems, Mercury Public Affairs, etc. all carried a
-- 'crypto' tag because they appeared in lobbying filings or comments that
-- mentioned crypto somewhere. The same pollution affected every other
-- sector. Real industry players (Fairshake, Coinbase, Lockheed, Pfizer)
-- were buried in top-N lists below hundreds of unrelated lobbyists.
--
-- This migration applies a curated whitelist per sector. An entity keeps a
-- sector tag only if it is type organization/pac/industry AND its name
-- matches a sector-specific keyword pattern (or it has a known crypto FEC
-- committee ID for the crypto sector).
--
-- Government bodies and legislative bodies have ALL their sector tags
-- stripped because they are agencies, not industry actors.
--
-- Each comparison that touches a JSONB path is wrapped in COALESCE because
-- those paths can return NULL when the key is missing, and NULL propagates
-- through AND/OR/NOT in three-valued SQL logic, silently turning the WHERE
-- clause into NULL (treated as FALSE). Migrations 014 and 015 in the
-- Supabase migration log capture the original buggy version and the fix;
-- this file is the consolidated correct version for the repo.


-- =============================================================================
-- 0. Strip ALL sector tags from government and legislative bodies
-- =============================================================================

update entities
set sectors = '{}'::text[]
where type in ('government_body','legislative_body')
  and sectors is not null
  and array_length(sectors, 1) > 0;


-- =============================================================================
-- 1. Crypto
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'crypto')
where 'crypto' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and (
      coalesce(external_ids->>'fec_committee_id' in ('C00835959','C00836221','C00848440'), false)
      or coalesce(name ~* '\m(crypto|bitcoin|blockchain|coinbase|binance|kraken|gemini|circle|ripple|tether|polygon|polymarket|solana|ethereum|FTX|paradigm|pantera|galaxy digital|marathon digital|riot blockchain|coin center|chainalysis|chamber of digital commerce|digital asset|web3|stablecoin|defi|uniswap|consensys|bitfury|HDR Global|world liberty|craft ventures|trump memecoin|defend american jobs|protect progress)\M', false)
      or coalesce(name ~* '(andreessen|a16z|ah capital)', false)
    )
  );


-- =============================================================================
-- 2. Defense
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'defense')
where 'defense' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(lockheed|raytheon|northrop|boeing|general dynamics|RTX|L3harris|huntington ingalls|booz allen|leidos|palantir|anduril|kratos|aerospace|defense|military|missile|fighter|nuclear weapons|weapons|munition|drone|tank|warship|submarine|stealth|combat|armament|TRW|grumman|sikorsky|pratt|whitney|safran|thales|BAE systems)\M', false)
  );


-- =============================================================================
-- 3. Pharmaceuticals
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'pharmaceuticals')
where 'pharmaceuticals' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(pfizer|merck|lilly|novartis|pharma|drug|biotech|abbvie|johnson \& johnson|J&J|GSK|glaxosmithkline|astrazeneca|bristol[ -]myers|sanofi|roche|moderna|biontech|amgen|gilead|regeneron|vertex|biogen|celgene|alnylam|takeda|teva|mallinckrodt|endo|allergan|bayer|novo nordisk|eli lilly|PhRMA|biopharm|vaccine|medicines|therapeutic)\M', false)
  );


-- =============================================================================
-- 4. Energy / Fossil Fuels
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'energy_fossil_fuels')
where 'energy_fossil_fuels' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(exxon|chevron|BP|shell|oil|gas|petroleum|coal|fossil|fracking|pipeline|refinery|drilling|conocophillips|marathon petroleum|valero|phillips 66|occidental|anadarko|hess|halliburton|schlumberger|baker hughes|kinder morgan|williams cos|enbridge|TC energy|API|american petroleum|edison electric|peabody|arch coal|murray energy|continental resources|EQT|antero|range resources|cabot oil|cheniere|LNG|refining)\M', false)
  );


-- =============================================================================
-- 5. Tech / AI
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'tech_ai')
where 'tech_ai' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(google|alphabet|apple|meta|facebook|microsoft|amazon|adobe|nvidia|intel|AMD|oracle|salesforce|cisco|IBM|HP|dell|qualcomm|broadcom|netflix|tesla|spacex|openai|anthropic|deepmind|tiktok|bytedance|uber|lyft|airbnb|stripe|paypal|twitter|X corp|linkedin|reddit|snap|pinterest|spotify|yelp|ebay|samsung|sony|huawei|nokia|ericsson|VMware|softbank|paradigm|sequoia|kleiner|founders fund|techcrunch|software|semiconductor|tech industry|internet|chip)\M', false)
  );


-- =============================================================================
-- 6. Finance / Banking
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'finance_banking')
where 'finance_banking' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(goldman|JPMorgan|JP morgan|chase|citi|citigroup|bank of america|wells fargo|morgan stanley|barclays|credit suisse|UBS|deutsche bank|HSBC|state street|northern trust|BNY mellon|capital one|US bancorp|truist|PNC|TD bank|charles schwab|fidelity|vanguard|blackrock|black rock|carlyle|KKR|blackstone|apollo|bain capital|silver lake|TPG|ares|warburg|millennium|citadel|two sigma|bridgewater|elliott|paulson|lone pine|tiger global|coatue|D.E. shaw|renaissance technologies|hedge fund|private equity|investment bank|securities|asset management|capital markets|brokerage|financial services|wall street|sifma|ICI|ABA|american bankers|FSR|financial roundtable|NAFCU|MBA|mortgage bankers|credit union|broker[- ]dealer)\M', false)
  );


-- =============================================================================
-- 7. Insurance
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'insurance')
where 'insurance' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(insurance|insurer|AIG|allstate|progressive|GEICO|metlife|state farm|aflac|travelers|prudential|chubb|hartford|farmers insurance|liberty mutual|nationwide|USAA|guardian|mass mutual|new york life|northwestern mutual|principal financial|lincoln financial|unum|CNA financial|berkshire|markel|cincinnati financial|american international|zurich|allianz|axa|swiss re|munich re|RGA|reinsurance|underwriter|actuarial|NAIC|americas health insurance|AHIP|NAIFA|IIABA|big I)\M', false)
  );


-- =============================================================================
-- 8. Utilities
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'utilities')
where 'utilities' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(utility|utilities|electric|power|nextera|dominion energy|duke energy|southern company|NRG|exelon|american electric|AEP|xcel|consolidated edison|ConEd|sempra|PG\&E|edison|entergy|first ?energy|alliant|ameren|CenterPoint|ETP|williams|TVA|tennessee valley|EEI|edison electric|natural gas distribution|pipeline operator|water utility|sewer|wastewater|grid|transmission|generation|nuclear power)\M', false)
  );


-- =============================================================================
-- 9. Sugar
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'sugar')
where 'sugar' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(sugar|cane|beet|fanjul|domino sugar|US sugar|florida crystals|imperial sugar|amalgamated sugar|western sugar|american sugar|sweetener|HFCS|corn syrup|ASCFA|sugar association|ASA|coca[- ]?cola|pepsico|nestle|hershey|mars inc|mondelez|general mills)\M', false)
  );


-- =============================================================================
-- 10. Corn / Ethanol
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'corn')
where 'corn' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(corn|ethanol|ADM|archer daniels|cargill|bunge|NCGA|national corn|growth energy|RFA|renewable fuels|POET|valero renewable|green plains|biofuel|RFS|renewable fuel standard|grain|elevator|farm bureau|monsanto|bayer|syngenta|pioneer hi[- ]bred|dekalb|john deere|deere \& co|case IH|AGCO|farm credit)\M', false)
  );


-- =============================================================================
-- 11. Israel lobby
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'israel_lobby')
where 'israel_lobby' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(AIPAC|J ?street|israel|zionist|pro[- ]israel|united democracy project|UDP|DMFI|democratic majority for israel|RJC|republican jewish coalition|ZOA|zionist organization|anti[- ]defamation|ADL|christians united for israel|CUFI|hadassah|JINSA|jewish institute|FDD|foundation for defense of democracies|WINEP|washington institute|JNF|jewish national fund|hillel|stand with us|mosaic|jerusalem)\M', false)
  );


-- =============================================================================
-- 12. Trump Inc
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'trump_inc')
where 'trump_inc' = ANY(sectors)
  and not (
    type in ('organization','pac','industry')
    and coalesce(name ~* '\m(trump|mar[- ]a[- ]lago|truth social|TMTG|trump media|trump organization|DJT|world liberty|trump tower|trump hotel|trump national|trump golf|trump winery|trump steaks|trump university|kushner|jared kushner|ivanka|don jr|donald jr|elon musk|sacks|david sacks|witkoff|stephen miller)\M', false)
  );


-- =============================================================================
-- 13. Think tanks
-- =============================================================================

update entities
set sectors = array_remove(sectors, 'think_tanks')
where 'think_tanks' = ANY(sectors)
  and not (
    type in ('organization','think_tank','pac','industry')
    and coalesce(name ~* '\m(cato|brookings|heritage|AEI|american enterprise|RAND|hoover|CFR|council on foreign relations|new america|center for american progress|CAP|claremont|federalist society|manhattan institute|hudson|peterson institute|niskanen|mercatus|reason foundation|foundation|institute|policy center|council|think tank|atlantic council|wilson center|aspen institute|carnegie endowment|bipartisan policy|americans for prosperity|heritage action|club for growth|ALEC|american legislative exchange)\M', false)
  );
