# Strategy

This bot is a per-asset trend follower with a drawdown guard. It trades ETH, SOL and
RAY against BTC on 15-minute candles, starting from 1 BTC of paper money.

## Signal

For each asset it keeps the closes in BTC (pBTC per whole unit) and computes a
24-candle simple moving average (6 hours). The trend is up when the latest close is
more than 0.2% above that average, and down when it is more than 1.0% below it.
The exit band is deliberately wider than the entry band: a small dip below the
average does not close a position, which keeps the bot from buying and selling on
every wiggle. It needs 24 closes of history before it can trade an asset at all.

## Sizing

A buy takes 30% of total holdings (BTC balance plus positions at their latest
closes). At most the three assets are held, so at most about 90% is invested and
some cash stays free. A buy is clamped to what the cash balance can actually afford
(never below the protocol minimum of 20%), so a buy the replay would reject for
insufficient funds is never sent.

## Exits

A position is sold in full (100%) when the trend turns down — the close falls more
than 1.0% below the moving average — or when the drawdown guard fires: the close
falls 5% below the highest close since that position was entered. The guard caps
how much any single position can lose, which matters because the score is the final
BTC times one minus the worst drawdown. A sell of 100% always closes the whole
position, even if it has shrunk.

## Ledger tracking

The bot simulates the ledger itself: it knows its BTC balance, its position size
per asset, and which order is pending. An order fills at the next candle's open
only when the next line for that asset is exactly 15 minutes later; if the asset
has no candle at the next step, the order was rejected and nothing changes. Only
one order per asset is pending at a time. All price comparisons use BigInt, there
is no randomness and no network, so two runs give identical decisions.
