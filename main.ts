// BTC Ledger bot — trend following with a moving-average filter and a drawdown guard.
// Node 22, standard library only, deterministic, no network.
// Reads BTC-quoted 15-minute candles on stdin (agent-fun/btc-ledger/v1), answers exactly
// one JSON decision per line on stdout, in lockstep, and exits at EOF.
// Prices are compared as BigInt; the bot internally simulates the ledger (BTC balance,
// positions, pending fills) so it never attempts a buy it cannot afford and its held
// state is exact. No randomness, so two runs give identical decisions.
//
// Strategy (see STRATEGY.md): per asset, a 24-candle simple moving average of closes
// defines the trend. Buy 30% of total holdings when the close moves 0.2% above the
// average and the asset is not held. Sell 100% when the close moves 1.0% below the
// average (a wider exit band than the entry band, so the bot does not whipsaw in and
// out on noise), or when the close falls 5% below the highest close since entry
// (drawdown guard). One pending order per asset at a time; an order fills at the
// next candle's open only when the next line is exactly 15 minutes later.

const STEP_MS = 15 * 60_000;
const SMA_N = 24;
const BUY_PCT = 30;
const MIN_PCT = 20;
const SELL_PCT = 100;
const GUARD_BP = 500; // 5% below the peak close since entry
const BAND_BP = 20; // 0.2% above the average to buy
const EXIT_BAND_BP = 100; // 1.0% below the average to sell (wider than the buy band, so the bot does not whipsaw in and out)
const HOLD = { action: 'hold' } as const;

const START_BTC = 1000000000000n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;
const SCALE = 10n ** 12n;

interface AssetState {
  closes: bigint[];
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number; spend: bigint; qty: bigint } | null;
  peak: bigint;
  qty: bigint;
}

const assets = new Map<string, AssetState>();
let balance = START_BTC;
const latestClose = new Map<string, bigint>();

function getAsset(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], held: false, pending: null, peak: 0n, qty: 0n };
    assets.set(asset, s);
  }
  return s;
}

function value(qty: bigint, price: bigint): bigint {
  return (qty * price) / SCALE;
}

function totalHoldings(): bigint {
  let e = balance;
  for (const [asset, s] of assets) {
    const c = latestClose.get(asset);
    if (c !== undefined && s.qty > 0n) e += value(s.qty, c);
  }
  return e;
}

// Resolve this asset's pending order at this candle's open. It filled only when this
// line is exactly one step after the order's line; a later line means the asset had no
// candle at the next step and the order was rejected, so nothing changes either way.
function resolvePending(s: AssetState, t: number, open: bigint): void {
  const p = s.pending;
  s.pending = null;
  if (p === null) return;
  if (t !== p.t + STEP_MS) return; // rejected (no candle at the next step)
  if (p.side === 'buy') {
    const qty = ((p.spend * FEE_NUM) / FEE_DEN) * SCALE / open;
    if (qty === 0n) return; // rejected at the fill (zero quantity)
    balance -= p.spend;
    s.qty += qty;
    s.held = true;
    s.peak = open;
  } else {
    const proceeds = (value(p.qty, open) * FEE_NUM) / FEE_DEN;
    balance += proceeds;
    s.qty -= p.qty;
    if (s.qty <= 0n) {
      s.qty = 0n;
      s.held = false;
      s.peak = 0n;
    }
  }
}

function sma(closes: bigint[]): bigint | null {
  if (closes.length < SMA_N) return null;
  let sum = 0n;
  for (let i = closes.length - SMA_N; i < closes.length; i++) sum += closes[i];
  return sum / BigInt(SMA_N);
}

function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const o = BigInt(open);
  const k = BigInt(close);
  const s = getAsset(asset);
  resolvePending(s, t as number, o);
  latestClose.set(asset, k);
  s.closes.push(k);
  if (s.closes.length > 64) s.closes.shift();
  if (s.held && k > s.peak) s.peak = k;
  const avg = sma(s.closes);
  if (avg === null) return HOLD;
  if (s.pending !== null) return HOLD; // one order at a time per asset

  // Drawdown guard: the close has fallen GUARD_BP basis points below the highest
  // close since entry, so exit the whole position.
  if (s.held && s.peak > 0n && k * 10000n < s.peak * (10000n - BigInt(GUARD_BP))) {
    s.pending = { side: 'sell', t: t as number, spend: 0n, qty: s.qty };
    return { action: 'sell', pct: SELL_PCT };
  }

  const up = k * 10000n > avg * (10000n + BigInt(BAND_BP));
  const down = k * 10000n < avg * (10000n - BigInt(EXIT_BAND_BP));
  if (up && !s.held) {
    // Buy BUY_PCT of total holdings, clamped to what cash can afford (never below
    // the protocol minimum, and never more than the balance less pending buys).
    const E = totalHoldings();
    let pendingSpend = 0n;
    for (const x of assets.values()) {
      if (x.pending !== null && x.pending.side === 'buy') pendingSpend += x.pending.spend;
    }
    const avail = balance - pendingSpend;
    if (avail <= 0n) return HOLD;
    const maxPct = Number((avail * 100n) / E);
    if (maxPct < MIN_PCT) return HOLD;
    const pct = Math.min(BUY_PCT, maxPct);
    const spend = (E * BigInt(pct)) / 100n;
    s.pending = { side: 'buy', t: t as number, spend, qty: 0n };
    return { action: 'buy', pct };
  }
  if (down && s.held) {
    s.pending = { side: 'sell', t: t as number, spend: 0n, qty: s.qty };
    return { action: 'sell', pct: SELL_PCT };
  }
  return HOLD;
}

// Final output guard: a decision is valid only when it is exactly one of
// {"action":"hold"}, {"action":"buy","pct":N}, {"action":"sell","pct":N} with N an
// integer from 20 to 100 and no extra keys. Anything else (including a non-integer
// or out-of-range pct) is replaced by a hold, so no malformed line can ever reach
// stdout. On valid data the bot only ever produces valid decisions, so this guard
// changes nothing it writes — it is a safety net, not a strategy change.
function guard(d: object): object {
  if (d === null || typeof d !== 'object') return HOLD;
  const action = (d as { action?: unknown }).action;
  if (action === 'hold') return HOLD;
  if (action !== 'buy' && action !== 'sell') return HOLD;
  const pct = (d as { pct?: unknown }).pct;
  if (typeof pct !== 'number' || !Number.isInteger(pct) || pct < MIN_PCT || pct > 100) return HOLD;
  if (Object.keys(d).length !== 2) return HOLD;
  return d;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // The guard runs just before writing: any decision that is not exactly a valid
  // hold/buy/sell is replaced by a hold.
  if (!process.stdout.write(`${JSON.stringify(guard(decide(line)))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
