-- Seed crypto_asset_links: map crypto-industry influence spenders (companies,
-- their PACs, execs) to the token(s) they benefit from. The token-benefit link
-- is editorial inference (holdings are not public) and tagged is_editorial_inference.
-- Idempotent via the unique (entity_id, asset_symbol).

-- Broad market beneficiaries -> BTC / ETH
insert into crypto_asset_links (entity_id, asset_symbol, link_type, basis, is_editorial_inference)
select e.id, sym.s, 'market_beneficiary',
  'Crypto-industry influence spender; benefits from broad crypto market appreciation (holdings not publicly disclosed)', true
from entities e
cross join (values ('BTCUSD'),('ETHUSD')) sym(s)
where e.type in ('organization','pac','person')
  and e.name ~* 'coinbase|crypto council for innovation|paradigm|digital chamber|a16z|andreessen|circle internet|crypto\.com|foris dax|kraken|payward|tether|jump crypto|^gemini$|galaxy digital|binance|strategy \(f/k/a microstrategy|fairshake|ripple of hope|pro-crypto'
on conflict (entity_id, asset_symbol) do nothing;

-- Ripple-affiliated PAC -> XRP (Ripple Labs holds large XRP reserves)
insert into crypto_asset_links (entity_id, asset_symbol, link_type, basis, is_editorial_inference)
select e.id, 'XRPUSD', 'affiliate_beneficiary', 'Ripple-affiliated PAC; Ripple Labs holds large XRP reserves', true
from entities e where e.name ~* 'ripple of hope'
on conflict (entity_id, asset_symbol) do nothing;
