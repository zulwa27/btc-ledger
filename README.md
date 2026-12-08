# BTC Ledger: Trade 14 Assets, Keep the Most BTC

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/zulwa27/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/zulwa27/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trend-following paper-trading bot that starts with 1 BTC and trades ETH, SOL and
RAY against BTC on 15-minute candles. Per asset it follows a 24-candle moving
average of closes: it buys 30% of total holdings when the close moves above the
average, and sells everything when the close falls well below it or drops 5%
below its peak since entry. See STRATEGY.md for how it decides.

## Entry

- Owner: zulwa27
- Repository: btc-ledger
- Run: `node main.ts`

The program reads one JSON candle per line on stdin and writes exactly one JSON
decision per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":N}` or
`{"action":"sell","pct":N}`), then exits at end of input.

Referral code: ye4hnwc8
