import type { StockMarketIndex, StockQuote } from './types';

/**
 * @file shared/vpsParser.ts
 * @brief Shared parser for live VPS bgapidatafeed JSON records used by both frontend and Worker.
 */

export interface VpsRawItem {
  sym?: string;
  marketId?: string;
  c?: number;
  f?: number;
  r?: number;
  lastPrice?: number;
  lot?: number;
  ot?: string;
  changePc?: string;
  g1?: string;
  g2?: string;
  g3?: string;
  g4?: string;
  g5?: string;
  g6?: string;
  fBVol?: string;
  fSVolume?: string;
}

const TICKER_META: Record<string, { name: string; sector: string; pe: number; pb: number; eps: number; roe: number; marketCapB: number; rsi14: number }> = {
  FPT: { name: 'FPT Corp', sector: 'Công nghệ & Bán lẻ', pe: 22.1, pb: 4.8, eps: 2018, roe: 27.2, marketCapB: 65_800, rsi14: 58.4 },
  VCB: { name: 'Vietcombank', sector: 'Ngân hàng', pe: 14.9, pb: 2.6, eps: 6125, roe: 20.1, marketCapB: 520_300, rsi14: 54.2 },
  HPG: { name: 'Hoa Phat Group', sector: 'Công nghiệp & Vật liệu', pe: 14.5, pb: 1.5, eps: 1865, roe: 11.4, marketCapB: 176_500, rsi14: 57.1 },
  SSI: { name: 'SSI Securities', sector: 'Chứng khoán', pe: 17.4, pb: 2.0, eps: 1514, roe: 12.6, marketCapB: 53_200, rsi14: 59.8 },
  MWG: { name: 'Mobile World', sector: 'Công nghệ & Bán lẻ', pe: 22.4, pb: 3.1, eps: 2649, roe: 15.3, marketCapB: 89_500, rsi14: 49.2 },
  TCB: { name: 'Techcombank', sector: 'Ngân hàng', pe: 8.1, pb: 1.2, eps: 2981, roe: 16.4, marketCapB: 170_200, rsi14: 56.5 },
  MBB: { name: 'MB Bank', sector: 'Ngân hàng', pe: 6.2, pb: 1.3, eps: 4129, roe: 22.1, marketCapB: 135_800, rsi14: 62.0 },
  STB: { name: 'Sacombank', sector: 'Ngân hàng', pe: 7.4, pb: 1.3, eps: 4594, roe: 18.7, marketCapB: 64_100, rsi14: 64.1 },
  ACB: { name: 'ACB Bank', sector: 'Ngân hàng', pe: 6.8, pb: 1.2, eps: 2875, roe: 21.3, marketCapB: 87_400, rsi14: 55.3 },
  VNM: { name: 'Vinamilk', sector: 'Tiêu dùng & Năng lượng', pe: 15.6, pb: 4.1, eps: 4211, roe: 26.8, marketCapB: 137_300, rsi14: 45.8 },
  VND: { name: 'VNDirect', sector: 'Chứng khoán', pe: 12.4, pb: 1.1, eps: 1149, roe: 9.8, marketCapB: 21_700, rsi14: 43.2 },
  VCI: { name: 'Vietcap', sector: 'Chứng khoán', pe: 18.9, pb: 2.2, eps: 1885, roe: 12.4, marketCapB: 25_900, rsi14: 58.6 },
  DGW: { name: 'Digiworld', sector: 'Công nghệ & Bán lẻ', pe: 18.1, pb: 3.0, eps: 2450, roe: 16.8, marketCapB: 9_800, rsi14: 56.2 },
  HSG: { name: 'Hoa Sen Group', sector: 'Công nghiệp & Vật liệu', pe: 13.5, pb: 1.1, eps: 1448, roe: 8.6, marketCapB: 12_100, rsi14: 47.4 },
  PVS: { name: 'PTSC Services', sector: 'Tiêu dùng & Năng lượng', pe: 16.5, pb: 1.4, eps: 2369, roe: 9.1, marketCapB: 18_600, rsi14: 59.0 },
  ACV: { name: 'Airports Corp VN', sector: 'Công nghiệp & Vật liệu', pe: 26.8, pb: 4.5, eps: 4496, roe: 18.2, marketCapB: 262_300, rsi14: 60.5 },
};

export const DEFAULT_BOARD_SYMBOLS = Object.keys(TICKER_META);

/**
 * @brief Parses a VPS pipe-delimited order book level string (e.g. "44.6|720|i").
 * @param raw Pipe-delimited string from VPS g1..g6.
 * @return Parsed price and share volume (VPS lots * 10).
 */
function parseOrderLevel(raw?: string): { price: number; vol: number } {
  if (!raw) return { price: 0, vol: 0 };
  const [pStr, vStr] = raw.split('|');
  const price = Number.parseFloat(pStr ?? '0') || 0;
  const vol = Math.round((Number.parseFloat(vStr ?? '0') || 0) * 10);
  return { price, vol };
}

/**
 * @brief Converts a raw VPS bgapidatafeed item into a normalized StockQuote.
 * @param item Raw VPS JSON record.
 * @return Normalized StockQuote.
 */
export function parseVpsStockItem(item: VpsRawItem): StockQuote {
  const symbol = (item.sym ?? 'FPT').toUpperCase();
  const meta = TICKER_META[symbol];
  const refPrice = Number(item.r ?? 0);
  const ceilPrice = Number(item.c ?? 0);
  const floorPrice = Number(item.f ?? 0);
  const last = Number(item.lastPrice ?? 0);
  const price = last > 0 ? last : refPrice;
  const change = Math.round((price - refPrice) * 100) / 100;
  const changePct = refPrice > 0 ? Math.round((change / refPrice) * 10000) / 100 : 0;

  const bids = [parseOrderLevel(item.g1), parseOrderLevel(item.g2), parseOrderLevel(item.g3)];
  const asks = [parseOrderLevel(item.g4), parseOrderLevel(item.g5), parseOrderLevel(item.g6)];

  const foreignBuy = Math.round(Number.parseFloat(item.fBVol ?? '0') || 0);
  const foreignSell = Math.round(Number.parseFloat(item.fSVolume ?? '0') || 0);

  return {
    symbol,
    exchange: item.marketId === 'STX' ? 'HNX' : item.marketId === 'UPX' ? 'UPCOM' : 'HOSE',
    name: meta?.name ?? `${symbol} Corp`,
    sector: meta?.sector ?? 'VN30',
    refPrice,
    ceilPrice,
    floorPrice,
    price,
    change,
    changePct,
    volume: Math.round((Number(item.lot ?? 0) || 0) * 10),
    bid1: bids[0].price || price,
    ask1: asks[0].price || price,
    bids,
    asks,
    pe: meta?.pe ?? 14.5,
    pb: meta?.pb ?? 1.8,
    eps: meta?.eps ?? 2200,
    roe: meta?.roe ?? 15.0,
    marketCapB: meta?.marketCapB ?? 45_000,
    foreignBuy,
    foreignSell,
    foreignNet: foreignBuy - foreignSell,
    rsi14: meta?.rsi14 ?? 55.0,
  };
}

/** @brief Raw VPS bgapidatafeed index record from /getlistindexdetail/10,11,02. */
export interface VpsRawIndexItem {
  mc?: string;
  cIndex?: number;
  oIndex?: number;
  vol?: number;
  value?: number;
  time?: string;
  ot?: string;
}

const INDEX_CODE_LABELS: Record<string, { code: string; name: string }> = {
  '10': { code: 'VNINDEX', name: 'VN-Index' },
  '11': { code: 'VN30', name: 'VN30' },
  '02': { code: 'HNX', name: 'HNX-Index' },
};

/**
 * @brief Converts a raw VPS index record (`mc: 10|11|02`) into a signed {@link StockMarketIndex}.
 * @param item Raw VPS JSON record.
 * @return Normalized StockMarketIndex or null if index values are absent.
 */
export function parseVpsIndexItem(item: VpsRawIndexItem): StockMarketIndex | null {
  if (!item || !item.mc || typeof item.cIndex !== 'number') return null;
  const meta = INDEX_CODE_LABELS[item.mc] ?? { code: item.mc, name: item.mc };
  const refValue = typeof item.oIndex === 'number' && item.oIndex > 0 ? item.oIndex : item.cIndex;
  const change = Math.round((item.cIndex - refValue) * 100) / 100;
  const changePct = refValue > 0 ? Math.round((change / refValue) * 10000) / 100 : 0;

  const otParts = (item.ot ?? '').split('|');
  const advances = Number.parseInt(otParts[3] ?? '0', 10) || 0;
  const declines = Number.parseInt(otParts[4] ?? '0', 10) || 0;
  const unchanged = Number.parseInt(otParts[5] ?? '0', 10) || 0;

  return {
    code: meta.code,
    name: meta.name,
    value: Math.round(item.cIndex * 100) / 100,
    refValue: Math.round(refValue * 100) / 100,
    change,
    changePct,
    volumeM: Math.round(((item.vol ?? 0) / 1_000_000) * 10) / 10,
    valueB: Math.round((item.value ?? 0) / 1000),
    advances,
    declines,
    unchanged,
    time: item.time ?? '',
  };
}
