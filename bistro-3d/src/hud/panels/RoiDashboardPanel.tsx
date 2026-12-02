import { computeRestaurantRoiDashboard, getRestaurantAmbienceOverview, getRestaurantState } from '@averoverse-restaurant';
import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useBistroStore } from '../../store/useBistroStore';
import { formatVnd } from '../format';

/**
 * @file bistro-3d/src/hud/panels/RoiDashboardPanel.tsx
 * @brief Ruled Ledger ROI & P&L statement powered by restaurantEngine.
 */

export function RoiDashboardPanel() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const marketByItem = useBistroStore((s) => s.marketByItem);
  const actionBusy = useBistroStore((s) => s.actionBusy);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const isReadOnly = Boolean(visitingOwner);
  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );
  const marketPrices = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    return prices;
  }, [marketByItem]);

  const roi = useMemo(
    () => computeRestaurantRoiDashboard(restaurant, marketPrices),
    [restaurant, marketPrices],
  );
  const ambienceOverview = useMemo(
    () => getRestaurantAmbienceOverview(restaurant),
    [restaurant],
  );

  const chartPoints = useMemo(() => {
    const settled = (restaurant.cycleHistory ?? []).map((pt) => ({ ...pt, isLive: false }));
    const liveServed = Object.values(restaurant.cycleDishSales ?? {}).reduce((s, n) => s + n, 0);
    const livePt = {
      cycle: activeGarden.cycle,
      revenueVnd: roi.summary.cycleRevenueVnd,
      ingredientSpendVnd: roi.summary.cycleIngredientSpendVnd,
      payrollVnd: roi.summary.cycleEstimatedPayrollVnd,
      netProfitVnd: roi.summary.cycleNetProfitVnd,
      roiPct: roi.summary.cycleRoiPct,
      servedCount: liveServed,
      isLive: true,
    };
    return [...settled.filter((p) => p.cycle !== activeGarden.cycle), livePt].slice(-14);
  }, [restaurant.cycleHistory, restaurant.cycleDishSales, activeGarden.cycle, roi]);

  const activeIdx =
    selectedIdx !== null && selectedIdx < chartPoints.length ? selectedIdx : chartPoints.length - 1;
  const activePt = chartPoints[activeIdx];

  return (
    <div className="space-y-3 text-xs">
      {/* Loss Alert Banner */}
      {roi.lossMenuDishes.length > 0 ? (
        <div
          className="paper-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--wax)', background: 'var(--wax-soft)' }}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--wax)' }} />
            <div>
              <div className="font-display font-extrabold" style={{ color: 'var(--wax)' }}>
                Cảnh báo bán lỗ: {roi.lossMenuDishes.map((d) => d.name).join(', ')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-main)' }}>
                Giá vốn Market hiện cao hơn giá bán món. Hãy chuyển nguyên liệu 0đ từ Vườn hoặc tắt món lỗ!
              </div>
            </div>
          </div>
          {restaurant.activeMenu.length > 1 && !isReadOnly && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => {
                void (async () => {
                  for (const lossDish of roi.lossMenuDishes) {
                    await dispatchRestaurantAction({ type: 'toggle_menu', dishId: lossDish.dishId });
                  }
                })();
              }}
              className="game-btn rounded-xl border-2 px-3 py-1.5 text-[11px] font-extrabold text-white"
              style={{ background: 'var(--wax)', borderColor: 'var(--wood-border)' }}
            >
              Tắt món lỗ
            </button>
          )}
        </div>
      ) : (
        <div
          className="paper-card rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--herb)', background: 'var(--herb-soft)' }}
        >
          <span className="font-bold" style={{ color: 'var(--herb)' }}>
            ✓ Tất cả món đang bán đều có biên lợi nhuận dương theo giá Market hiện tại.
          </span>
          {roi.bestRoiDish && (
            <span className="font-num text-[11px] font-extrabold" style={{ color: 'var(--herb)' }}>
              Tốt nhất: {roi.bestRoiDish.name} (+{roi.bestRoiDish.roiPct}%)
            </span>
          )}
        </div>
      )}

      {/* 4 Ruled Ledger KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="paper-card rounded-2xl p-2.5 space-y-0.5">
          <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
            Lãi ròng Cycle #{activeGarden.cycle}
          </div>
          <div
            className="font-num text-sm font-extrabold"
            style={{ color: roi.summary.cycleNetProfitVnd >= 0 ? 'var(--herb)' : 'var(--wax)' }}
          >
            {roi.summary.cycleNetProfitVnd >= 0 ? '+' : ''}
            {formatVnd(roi.summary.cycleNetProfitVnd)}
          </div>
          <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            ROI: {roi.summary.cycleRoiPct >= 0 ? '+' : ''}
            {roi.summary.cycleRoiPct}%
          </div>
        </div>

        <div className="paper-card rounded-2xl p-2.5 space-y-0.5">
          <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
            Tổng Lãi Tích lũy
          </div>
          <div
            className="font-num text-sm font-extrabold"
            style={{ color: roi.summary.totalNetProfitVnd >= 0 ? 'var(--herb)' : 'var(--wax)' }}
          >
            {roi.summary.totalNetProfitVnd >= 0 ? '+' : ''}
            {formatVnd(roi.summary.totalNetProfitVnd)}
          </div>
          <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            ROI Tổng: {roi.summary.totalRoiPct >= 0 ? '+' : ''}
            {roi.summary.totalRoiPct}% ({restaurant.totalServed} lượt)
          </div>
        </div>

        <div className="paper-card rounded-2xl p-2.5 space-y-0.5">
          <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
            Hòa vốn & Ambience
          </div>
          <div className="font-num text-sm font-extrabold" style={{ color: 'var(--gold-deep)' }}>
            {roi.summary.breakEvenDishesPerCycle} món · {ambienceOverview.ambience.score}/100✨
          </div>
          <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            Lương {formatVnd(roi.summary.cycleEstimatedPayrollVnd)} · Bảo trì {formatVnd(ambienceOverview.ambience.upkeepPerCycleVnd)}/c
          </div>
        </div>

        <div className="paper-card rounded-2xl p-2.5 space-y-0.5">
          <div className="text-[10px] font-bold" style={{ color: 'var(--ink-muted)' }}>
            Tổng Chi phí
          </div>
          <div className="font-num text-sm font-extrabold">{formatVnd(roi.summary.totalCostVnd)}</div>
          <div className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
            Mkt {formatVnd(roi.summary.totalIngredientSpendVnd)} · Lương {formatVnd(roi.summary.totalPayrollPaidVnd)}
          </div>
        </div>
      </div>

      {/* Warm Ink ROI Chart */}
      <div className="paper-card rounded-2xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-display text-sm font-extrabold">📈 Biểu đồ ROI % theo Cycle</span>
          {activePt && (
            <span className="font-num text-[10px]" style={{ color: 'var(--ink-muted)' }}>
              C#{activePt.cycle} ({activePt.servedCount} suất) ·{' '}
              <strong style={{ color: activePt.roiPct >= 0 ? 'var(--herb)' : 'var(--wax)' }}>
                {activePt.roiPct >= 0 ? '+' : ''}
                {activePt.roiPct}%
              </strong>
            </span>
          )}
        </div>
        {(() => {
          const W = 520;
          const H = 135;
          const padL = 40;
          const padR = 16;
          const padT = 14;
          const padB = 22;
          const plotW = W - padL - padR;
          const plotH = H - padT - padB;
          const rois = chartPoints.map((p) => p.roiPct);
          const minR = Math.min(-20, ...rois);
          const maxR = Math.max(40, ...rois);
          const span = Math.max(10, maxR - minR);
          const yFor = (v: number) => padT + ((maxR - v) / span) * plotH;
          const xFor = (i: number) =>
            chartPoints.length <= 1 ? padL + plotW / 2 : padL + (i / (chartPoints.length - 1)) * plotW;
          const zeroY = yFor(0);
          const pts = chartPoints.map((p, i) => `${xFor(i)},${yFor(p.roiPct)}`).join(' ');
          return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32 select-none">
              <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} stroke="currentColor" opacity="0.25" strokeDasharray="3 3" />
              <text x={4} y={zeroY + 3} fontSize="10" fill="currentColor" opacity="0.6" className="font-num">
                0%
              </text>
              {chartPoints.length > 1 && (
                <polyline fill="none" stroke="#2e7d52" strokeWidth="2.5" points={pts} />
              )}
              {chartPoints.map((pt, idx) => (
                <g
                  key={pt.cycle}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => setSelectedIdx(idx)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={xFor(idx)}
                    cy={yFor(pt.roiPct)}
                    r={idx === activeIdx ? 5.5 : 4}
                    fill={pt.roiPct >= 0 ? '#e79c24' : '#c23b2b'}
                    stroke="#261811"
                    strokeWidth={pt.isLive ? 2.2 : 1.5}
                  />
                  <text x={xFor(idx)} y={H - 6} textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.65" className="font-num">
                    C{pt.cycle}
                  </text>
                </g>
              ))}
            </svg>
          );
        })()}
      </div>

      {/* Ledger Margin Table */}
      <div className="paper-card overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-[11px]">
          <thead>
            <tr className="border-b" style={{ borderColor: 'var(--paper-line)', color: 'var(--ink-muted)' }}>
              <th className="p-2.5">Món</th>
              <th className="p-2.5 text-right">Giá bán</th>
              <th className="p-2.5 text-right">Vốn Mkt</th>
              <th className="p-2.5 text-right">Lãi/món</th>
              <th className="p-2.5 text-right">ROI %</th>
              <th className="p-2.5 text-right">Đã bán</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--paper-line)' }}>
            {roi.dishes.slice(0, 18).map((d) => (
              <tr key={d.dishId}>
                <td className="p-2 font-bold">
                  {d.name}{' '}
                  {d.inActiveMenu && (
                    <span
                      className="ml-1 rounded px-1 py-0.2 text-[9px] font-extrabold"
                      style={{ background: 'var(--gold)', color: 'var(--gold-text)' }}
                    >
                      MENU
                    </span>
                  )}
                </td>
                <td className="p-2 text-right font-num">{formatVnd(d.sellPriceVnd)}</td>
                <td className="p-2 text-right font-num" style={{ color: 'var(--ink-muted)' }}>
                  {formatVnd(d.marketIngredientCostVnd)}
                </td>
                <td
                  className="p-2 text-right font-num font-bold"
                  style={{ color: d.grossProfitVnd < 0 ? 'var(--wax)' : 'var(--herb)' }}
                >
                  {d.grossProfitVnd >= 0 ? '+' : ''}
                  {formatVnd(d.grossProfitVnd)}
                </td>
                <td
                  className="p-2 text-right font-num font-extrabold"
                  style={{
                    color: d.isSellingAtLoss
                      ? 'var(--wax)'
                      : d.isLowMargin
                        ? 'var(--gold-deep)'
                        : 'var(--herb)',
                  }}
                >
                  {d.roiPct >= 0 ? '+' : ''}
                  {d.roiPct}%
                </td>
                <td className="p-2 text-right font-num">{d.servedTotal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
