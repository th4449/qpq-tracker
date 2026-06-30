-- Editorial direction tags for crypto_policy_events (bullish = favorable to the
-- industry, bearish = burden/enforcement). Keyword heuristic; refine by hand.
-- Used by the scorer so only profitable-direction pre-event moves count as the
-- insider signal (a rise before good news, or a drop before bad news).
update crypto_policy_events set
  direction = case
    when title ~* 'dismissal|withdrawal of interpretive|genius act|financial innovation and technology|innovation for u\.s\. stablecoins|approv' then 'bullish'
    when title ~* 'anti-money laundering|sanctions compliance|bank secrecy|\mbroker|payee statement|enforcement|complaint|hearing' then 'bearish'
    else direction end,
  metadata = metadata || jsonb_build_object('direction_basis','editorial keyword heuristic');
