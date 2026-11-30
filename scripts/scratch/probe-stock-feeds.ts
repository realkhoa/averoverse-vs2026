/**
 * @file scripts/scratch/probe-stock-feeds.ts
 * @brief Probes public Vietnamese stock news, market telemetry, and forum RSS/JSON endpoints with a strict 2.5s timeout.
 * @details Uses Promise.all with AbortSignal.timeout to identify zero-auth live feeds without blocking or hanging.
 */

interface ProbeTarget {
  readonly name: string;
  readonly url: string;
}

const TARGETS: readonly ProbeTarget[] = [
  { name: 'TCBS Activity', url: 'https://apipubaws.tcbs.com.vn/tcanalysis/v1/ticker/FPT/activity-news?page=0&size=5' },
  { name: 'TCBS Events', url: 'https://apipubaws.tcbs.com.vn/tcanalysis/v1/ticker/FPT/events-news?page=0&size=5' },
  { name: 'CafeF Related', url: 'https://s.cafef.vn/Ajax/Events_RelatedNews_New.aspx?symbol=FPT&floorID=0&configID=0&PageIndex=1&PageSize=5&Type=2' },
  { name: 'CafeF RSS', url: 'https://cafef.vn/thi-truong-chung-khoan.rss' },
  { name: 'Vietstock Cổ phiếu RSS', url: 'https://vietstock.vn/739/chung-khoan/co-phieu.rss' },
  { name: 'Vietstock Phân tích RSS', url: 'https://vietstock.vn/830/chung-khoan/nhan-dinh-phan-tich.rss' },
  { name: 'VnExpress Kinh doanh RSS', url: 'https://vnexpress.net/rss/kinh-doanh.rss' },
  { name: 'VnExpress Chứng khoán RSS', url: 'https://vnexpress.net/rss/chung-khoan.rss' },
  { name: 'VnEconomy Chứng khoán RSS', url: 'https://vneconomy.vn/chung-khoan.rss' },
  { name: 'TinNhanhCK RSS', url: 'https://www.tinnhanhchungkhoan.vn/rss/chung-khoan.rss' },
  { name: 'F319 Forum RSS', url: 'https://f319.com/forums/thi-truong-chung-khoan.3/index.rss' },
  { name: 'Simplize News', url: 'https://api.simplize.vn/api/company/news-event/list-news?ticker=FPT&page=0&size=5' },
  { name: 'SSI Fiin News', url: 'https://fiin-news.ssi.com.vn/News/GetNewsBySymbol?symbol=FPT&language=vn&page=1&pageSize=5' },
  { name: '24hMoney News', url: 'https://api-finance-t19.24hmoney.vn/v2/web/news/hot-news?page=1&per_page=5' },
  { name: 'CafeF Thị trường RSS2', url: 'https://cafef.vn/trang-chu.rss' },
];

/**
 * @brief Probes a single public feed endpoint with a strict 2.5s abort timeout.
 * @param target Endpoint descriptor.
 * @return Diagnostic line summarizing HTTP status, latency, and response preview.
 */
async function probeOne(target: ProbeTarget): Promise<string> {
  const start = performance.now();
  try {
    const res = await fetch(target.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json, application/rss+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(2500),
    });
    const text = await res.text();
    const ms = Math.round(performance.now() - start);
    const preview = text.replace(/\s+/g, ' ').slice(0, 140);
    return `[${res.status}] ${ms}ms | ${target.name} | len=${text.length} | ${preview}`;
  } catch (err) {
    const ms = Math.round(performance.now() - start);
    return `[ERR] ${ms}ms | ${target.name} | ${err instanceof Error ? err.message : String(err)}`;
  }
}

/**
 * @brief Runs all feed probes concurrently and prints results to stdout.
 * @return Promise resolving once all probes settle.
 */
async function main(): Promise<void> {
  const lines = await Promise.all(TARGETS.map(probeOne));
  for (const line of lines) {
    console.log(line);
  }
}

void main();
