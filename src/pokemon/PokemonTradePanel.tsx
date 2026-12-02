/**
 * @file src/pokemon/PokemonTradePanel.tsx
 * @brief Authenticated P2P Pokémon Exchange and Wonder Trade station UI panel.
 */

import { useState } from 'react';
import type {
  PokemonOwnedInstance,
  PokemonRarity,
  PokemonTradeListing,
  PokemonTrainerState,
} from '../../shared/types';
import {
  formatAbilityName,
  formatNatureTag,
  getDispatchedUidSet,
  RARITY_BADGE_CLASS,
} from './pokemonEngine';
import { formatDexId, formatPokemonName } from './pokedexData';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @brief Renders the Authenticated P2P Pokémon Market and Wonder Trade console tab.
 * @param props Trainer state, open D1 listings, auth flag, loading/busy states, last Wonder result, and action callbacks.
 * @return Trade & Wonder UI section.
 */
export function PokemonTradePanel({
  trainer,
  listings,
  isAuthenticated,
  loading,
  busy,
  lastWonderResult,
  onRefresh,
  onListPokemon,
  onBuyListing,
  onCancelListing,
  onWonderTrade,
  onOpenProfile,
  onInspectPokemon,
}: {
  trainer: PokemonTrainerState;
  listings: PokemonTradeListing[];
  isAuthenticated: boolean;
  loading: boolean;
  busy: boolean;
  lastWonderResult: { pokemon: PokemonOwnedInstance; partnerName: string } | null;
  onRefresh: () => void;
  onListPokemon: (boxIndex: number, priceYen: number) => void;
  onBuyListing: (listingId: string) => void;
  onCancelListing: (listingId: string) => void;
  onWonderTrade: (boxIndex: number) => void;
  onOpenProfile: (identifier: string) => void;
  onInspectPokemon: (dexId: number) => void;
}) {
  const fmtUi = useStealthFormatter();
  const dispatched = getDispatchedUidSet(trainer);
  const tradableBox = trainer.box
    .map((mon, boxIndex) => ({ mon, boxIndex }))
    .filter(({ mon }) => !mon.isFavorite && !mon.isMega && !dispatched.has(mon.uid));

  const [sellBoxIndex, setSellBoxIndex] = useState<number>(tradableBox[0]?.boxIndex ?? 0);
  const [sellPriceYen, setSellPriceYen] = useState<number>(25_000);
  const [wonderBoxIndex, setWonderBoxIndex] = useState<number>(tradableBox[0]?.boxIndex ?? 0);
  const [rarityFilter, setRarityFilter] = useState<PokemonRarity | 'all'>('all');
  const [shinyOnly, setShinyOnly] = useState(false);
  const [highIvOnly, setHighIvOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'price_asc' | 'price_desc' | 'iv_desc'>('recent');

  const safeSellIdx = tradableBox.some((b) => b.boxIndex === sellBoxIndex)
    ? sellBoxIndex
    : tradableBox[0]?.boxIndex ?? -1;
  const safeWonderIdx = tradableBox.some((b) => b.boxIndex === wonderBoxIndex)
    ? wonderBoxIndex
    : tradableBox[0]?.boxIndex ?? -1;

  const ivSum = (m: PokemonOwnedInstance): number =>
    m.ivs ? m.ivs.hp + m.ivs.atk + m.ivs.def + m.ivs.spa + m.ivs.spd + m.ivs.spe : 0;

  const q = searchText.trim().toLowerCase();
  const filteredListings = listings
    .filter((l) => {
      if (rarityFilter !== 'all' && l.rarity !== rarityFilter) return false;
      if (shinyOnly && !l.isShiny) return false;
      if (highIvOnly && ivSum(l.pokemon) < 150) return false;
      if (
        q &&
        !l.pokemonName.toLowerCase().includes(q) &&
        !l.sellerUsername.toLowerCase().includes(q) &&
        !(l.pokemon.nickname ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceYen - b.priceYen;
      if (sortBy === 'price_desc') return b.priceYen - a.priceYen;
      if (sortBy === 'iv_desc') return ivSum(b.pokemon) - ivSum(a.pokemon);
      return b.createdAtMs - a.createdAtMs;
    });

  const netSellerPayout = Math.max(0, sellPriceYen - Math.floor(sellPriceYen * 0.05));

  return (
    <div className="space-y-3 max-w-4xl">
      {!isAuthenticated && (
        <div className="border border-warning bg-warning/15 px-3 py-2 text-[10px] text-warning">
          <strong>{fmtUi('🔒 Chế độ Guest chỉ xem:')}</strong> Hãy <strong>Đăng nhập / Đăng ký tài khoản</strong> ở thanh trên cùng để mở khóa Chợ Giao Dịch P2P &amp; Wonder Trade (chống clone farm giữa nhiều tab Guest).
        </div>
      )}

      {/* Wonder Trade Station */}
      <div className="border border-purple-400/50 bg-base-200/30 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
          <span className="font-semibold text-purple-300">{fmtUi('// 🎲 Wonder Trade Station (Đổi Ngẫu Nhiên Toàn Server)')}</span>
          <span className="text-[9px] text-base-content/60">
            Đổi 1 Pokémon trong PC Box lấy ngẫu nhiên 1 Pokémon từ bể người chơi (hoặc quà Wonder Relay nếu bể đang trống)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <select
            aria-label="Chọn Pokémon từ PC Box để Wonder Trade"
            value={safeWonderIdx}
            onChange={(e) => setWonderBoxIndex(Number(e.target.value))}
            className="border border-base-300 bg-base-100 px-2 py-1 text-[10px] max-w-xs"
          >
            {tradableBox.length === 0 ? (
              <option value={-1}>{fmtUi('Không có Pokémon hợp lệ trong PC Box (mở khóa 🔒 nếu có)')}</option>
            ) : (
              tradableBox.map(({ mon, boxIndex }) => (
                <option key={mon.uid} value={boxIndex}>
                  #{boxIndex + 1} {mon.isShiny ? fmtUi('★ ') : ''}
                  {formatPokemonName(mon.name)} Lv.{mon.level} (IV:{ivSum(mon)}/186)
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={busy || !isAuthenticated || safeWonderIdx < 0}
            onClick={() => onWonderTrade(safeWonderIdx)}
            className="border border-purple-400 bg-purple-500/20 px-3 py-1 font-semibold text-purple-200 hover:bg-purple-500/30 disabled:opacity-40"
          >
            {fmtUi('[🎲 Gửi Wonder Trade Ngay]')}
          </button>
        </div>

        {lastWonderResult && (
          <div className="border border-success/60 bg-success/10 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <span>
              {fmtUi('🎉 Vừa nhận từ')} <strong>{lastWonderResult.partnerName}</strong>:{' '}
              <strong className="text-success">
                {lastWonderResult.pokemon.isShiny ? fmtUi('★ SHINY ') : ''}
                {formatDexId(lastWonderResult.pokemon.dexId)} {formatPokemonName(lastWonderResult.pokemon.name)} Lv.
                {lastWonderResult.pokemon.level}
              </strong>{' '}
              {fmtUi(
                `(${formatNatureTag(lastWonderResult.pokemon.nature)} · IV ${ivSum(lastWonderResult.pokemon)}/186 · 💎 ${(lastWonderResult.pokemon.teraType ?? 'normal').toUpperCase()})`,
              )}
            </span>
            <button
              type="button"
              onClick={() => onInspectPokemon(lastWonderResult.pokemon.dexId)}
              className="border border-info/50 bg-base-100 px-2 py-0.5 text-[9px] text-info"
            >
              {fmtUi('[📖 Xem Pokédex]')}
            </button>
          </div>
        )}
      </div>

      {/* Create P2P Listing Form */}
      <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
        <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-info">{fmtUi('// 🏪 Đăng Bán Pokémon Lên Chợ P2P (Từ PC Box)')}</span>
          <span className="text-[9px] text-warning">{fmtUi('Phí sàn chống lạm phát: 5% · Giữ nguyên Cooldown lai 3 ngày')}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <select
            aria-label="Chọn Pokémon từ PC Box để đăng bán P2P"
            value={safeSellIdx}
            onChange={(e) => setSellBoxIndex(Number(e.target.value))}
            className="border border-base-300 bg-base-100 px-2 py-1 text-[10px] max-w-xs"
          >
            {tradableBox.length === 0 ? (
              <option value={-1}>{fmtUi('PC Box trống hoặc đang khóa Favorite 🔒')}</option>
            ) : (
              tradableBox.map(({ mon, boxIndex }) => (
                <option key={mon.uid} value={boxIndex}>
                  #{boxIndex + 1} {mon.isShiny ? fmtUi('★ ') : ''}
                  {formatPokemonName(mon.name)} Lv.{mon.level} [{(mon.rarity ?? 'common').toUpperCase()} · IV:{ivSum(mon)}]
                </option>
              ))
            )}
          </select>

          <label className="flex items-center gap-1">
            <span>Giá (¥):</span>
            <input
              type="number"
              min={1000}
              max={100000000}
              step={1000}
              value={sellPriceYen}
              onChange={(e) => setSellPriceYen(Math.max(1000, Number.parseInt(e.target.value, 10) || 1000))}
              className="w-28 border border-base-300 bg-base-100 px-2 py-1 text-[10px] outline-none"
            />
          </label>

          <span className="text-[9px] text-base-content/65">
            (Thực nhận: <strong className="text-success">+¥{netSellerPayout.toLocaleString('en-US')}</strong>)
          </span>

          <button
            type="button"
            disabled={busy || !isAuthenticated || safeSellIdx < 0}
            onClick={() => onListPokemon(safeSellIdx, sellPriceYen)}
            className="border border-info bg-info/20 px-3 py-1 font-semibold text-info hover:bg-info/30 disabled:opacity-40"
          >
            {fmtUi('[📤 Đăng Bán P2P]')}
          </button>
        </div>
      </div>

      {/* P2P Market Listings Board */}
      <div className="border border-base-300 bg-base-200/30 p-3 space-y-2">
        <div className="border-b border-base-300 pb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">
            {fmtUi(
              `// Sàn Giao Dịch P2P Pokémon (${filteredListings.length}/${listings.length} đang mở · Số dư: ¥${trainer.yen.toLocaleString('en-US')})`,
            )}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="border border-base-300 bg-base-100 px-2 py-0.5 text-[10px] hover:bg-base-200 disabled:opacity-40"
          >
            {loading ? 'Đang tải...' : fmtUi('[↻ Làm mới Sàn]')}
          </button>
        </div>

        {/* Market Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Tìm loài / người bán..."
            className="w-40 border border-base-300 bg-base-100 px-2 py-0.5 outline-none"
          />
          <select
            aria-label="Lọc rarity chợ P2P"
            value={rarityFilter}
            onChange={(e) => setRarityFilter(e.target.value as PokemonRarity | 'all')}
            className="border border-base-300 bg-base-100 px-1.5 py-0.5"
          >
            <option value="all">Rarity: Tất cả</option>
            <option value="common">Common</option>
            <option value="uncommon">Uncommon</option>
            <option value="rare">Rare</option>
            <option value="epic">Epic</option>
            <option value="legendary">Legendary</option>
            <option value="mythical">Mythical</option>
          </select>
          <select
            aria-label="Sắp xếp chợ P2P"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'price_asc' | 'price_desc' | 'iv_desc')}
            className="border border-base-300 bg-base-100 px-1.5 py-0.5"
          >
            <option value="recent">Mới nhất</option>
            <option value="price_asc">Giá tăng dần</option>
            <option value="price_desc">Giá giảm dần</option>
            <option value="iv_desc">Tổng IV</option>
          </select>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={shinyOnly} onChange={(e) => setShinyOnly(e.target.checked)} />
            <span>{fmtUi('★ Shiny')}</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={highIvOnly} onChange={(e) => setHighIvOnly(e.target.checked)} />
            <span>{fmtUi('📈 IV ≥ 150')}</span>
          </label>
        </div>

        {filteredListings.length === 0 ? (
          <div className="border border-base-300 bg-base-100 p-4 text-center text-[10px] text-base-content/55">
            // Không có Pokémon nào khớp bộ lọc trên Chợ P2P.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {filteredListings.map((item) => {
              const mon = item.pokemon;
              const totalIv = ivSum(mon);
              const totalEv = mon.evs
                ? mon.evs.hp + mon.evs.atk + mon.evs.def + mon.evs.spa + mon.evs.spd + mon.evs.spe
                : 0;
              return (
                <div key={item.id} className="border border-base-300 bg-base-100 p-2.5 space-y-1.5 text-[10px]">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      <span
                        onClick={() => onInspectPokemon(mon.dexId)}
                        className="font-bold text-info cursor-pointer hover:underline"
                        title="Xem chi tiết trong Pokédex"
                      >
                        {formatDexId(mon.dexId)}{' '}
                        {mon.nickname ? `${mon.nickname} (${formatPokemonName(mon.name)})` : formatPokemonName(mon.name)}{' '}
                        Lv.{mon.level}
                      </span>
                      {mon.isShiny && (
                        <span className="border border-warning bg-warning/20 px-1 text-[8px] font-bold text-warning">
                          {fmtUi('★ SHINY')}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center rounded-sm border px-1 py-0.5 text-[8px] font-bold uppercase leading-none ${RARITY_BADGE_CLASS[item.rarity]}`}
                      >
                        {item.rarity}
                      </span>
                      {mon.teraType && (
                        <span className="border border-cyan-400/50 bg-cyan-500/10 px-1 text-[8px] font-bold text-cyan-300 uppercase">
                          {fmtUi(`💎 ${mon.teraType}`)}
                        </span>
                      )}
                    </div>
                    <span className="font-bold text-warning">¥{item.priceYen.toLocaleString('en-US')}</span>
                  </div>

                  <div className="text-[9px] text-base-content/70">
                    [{mon.types.join('/')}] · {formatNatureTag(mon.nature)} ·{' '}
                    {mon.ability ? `Trait: ${formatAbilityName(mon.ability)}` : ''}
                  </div>
                  <div className="text-[9px] text-info/80">
                    IV: {totalIv}/186 (HP {mon.ivs?.hp ?? '?'}/ATK {mon.ivs?.atk ?? '?'}/SPE {mon.ivs?.spe ?? '?'}) · EV:{' '}
                    {totalEv}/510{mon.heldItem ? ` · Held: ${mon.heldItem}` : ''}
                  </div>
                  <div className="text-[9px] text-base-content/55">
                    Chiêu: {mon.moves.map((mv) => formatPokemonName(mv.name)).join(', ')}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-base-300/60">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(item.sellerUsername || item.sellerId)}
                      className="text-[9px] text-base-content/65 hover:text-info hover:underline"
                    >
                      Người bán: <strong>{item.sellerDisplayName}</strong> (@{item.sellerUsername})
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy || !isAuthenticated}
                        onClick={() => onCancelListing(item.id)}
                        title="Hủy bán nếu bạn là chủ đơn này"
                        className="border border-base-300 px-1.5 py-0.5 text-[9px] hover:border-warning disabled:opacity-40"
                      >
                        {fmtUi('[↩ Hủy (Chủ)]')}
                      </button>
                      <button
                        type="button"
                        disabled={busy || !isAuthenticated || trainer.yen < item.priceYen}
                        onClick={() => onBuyListing(item.id)}
                        className="border border-success bg-success/15 px-2.5 py-0.5 text-[9px] font-bold text-success hover:bg-success/25 disabled:opacity-40"
                      >
                        {fmtUi(`[💰 Mua ¥${item.priceYen.toLocaleString('en-US')}]`)}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
