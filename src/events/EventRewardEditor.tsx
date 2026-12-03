/**
 * @file src/events/EventRewardEditor.tsx
 * @brief Modular cross-game Reward Builder UI and draft serializers for Pokémon, Farm/Bistro/Flowers, Mutant Garden, and Stock rewards.
 */

import { useMemo, useState } from 'react';
import type {
  CommunityEventCharmKey,
  CommunityEventPokemonGrant,
  CommunityEventReward,
  EventCatalogItemOption,
  EventCatalogResponse,
} from '../../shared/eventTypes';
import { fetchPokemonDetail, type PokemonSummary } from '../pokemon/pokedexData';
import { formatRewardParts } from './eventHelpers';

/**
 * @brief Editable string-backed draft mirroring all fields in {@link CommunityEventReward}.
 */
export interface RewardFormDraft {
  pokemonYen: string;
  towerTickets: string;
  pokemonBp: string;
  redBalls: string;
  greatBalls: string;
  ultraBalls: string;
  masterBalls: string;
  pokemonPotions: string;
  pokemonSuperPotions: string;
  pokemonRevives: string;
  pokemonItems: Record<string, number>;
  pokemonBerries: Record<string, number>;
  pokemonUnlockCharms: CommunityEventCharmKey[];
  pokemonGrants: CommunityEventPokemonGrant[];
  gardenVnd: string;
  bistroGachaTickets: string;
  bistroXp: string;
  gardenInventory: Record<string, number>;
  flowerSeeds: Record<string, number>;
  flowerBundles: Record<string, number>;
  mutantCoins: string;
  mutantSeeds: Record<string, number>;
  mutantSupplies: Record<string, number>;
  mutantTools: Record<string, number>;
  stockCashVnd: string;
}

/**
 * @brief Creates a blank {@link RewardFormDraft} with all currencies and maps empty.
 * @return Initialized empty reward draft.
 */
export const EMPTY_REWARD_DRAFT = (): RewardFormDraft => ({
  pokemonYen: '',
  towerTickets: '',
  pokemonBp: '',
  redBalls: '',
  greatBalls: '',
  ultraBalls: '',
  masterBalls: '',
  pokemonPotions: '',
  pokemonSuperPotions: '',
  pokemonRevives: '',
  pokemonItems: {},
  pokemonBerries: {},
  pokemonUnlockCharms: [],
  pokemonGrants: [],
  gardenVnd: '',
  bistroGachaTickets: '',
  bistroXp: '',
  gardenInventory: {},
  flowerSeeds: {},
  flowerBundles: {},
  mutantCoins: '',
  mutantSeeds: {},
  mutantSupplies: {},
  mutantTools: {},
  stockCashVnd: '',
});

/**
 * @brief Converts a hydrated {@link CommunityEventReward} into an editable {@link RewardFormDraft}.
 * @param r Optional existing reward bundle from D1.
 * @return Draft preserving every currency, item map, charm, and Pokémon grant.
 */
export const rewardToDraft = (r?: CommunityEventReward | null): RewardFormDraft => ({
  pokemonYen: r?.pokemonYen ? String(r.pokemonYen) : '',
  towerTickets: r?.towerTickets ? String(r.towerTickets) : '',
  pokemonBp: r?.pokemonBp ? String(r.pokemonBp) : '',
  redBalls: r?.redBalls ? String(r.redBalls) : '',
  greatBalls: r?.greatBalls ? String(r.greatBalls) : '',
  ultraBalls: r?.ultraBalls ? String(r.ultraBalls) : '',
  masterBalls: r?.masterBalls ? String(r.masterBalls) : '',
  pokemonPotions: r?.pokemonPotions ? String(r.pokemonPotions) : '',
  pokemonSuperPotions: r?.pokemonSuperPotions ? String(r.pokemonSuperPotions) : '',
  pokemonRevives: r?.pokemonRevives ? String(r.pokemonRevives) : '',
  pokemonItems: r?.pokemonItems ? { ...r.pokemonItems } : {},
  pokemonBerries: r?.pokemonBerries ? { ...r.pokemonBerries } : {},
  pokemonUnlockCharms: r?.pokemonUnlockCharms ? [...r.pokemonUnlockCharms] : [],
  pokemonGrants: r?.pokemonGrants ? r.pokemonGrants.map((g) => ({ ...g })) : [],
  gardenVnd: r?.gardenVnd ? String(r.gardenVnd) : '',
  bistroGachaTickets: r?.bistroGachaTickets ? String(r.bistroGachaTickets) : '',
  bistroXp: r?.bistroXp ? String(r.bistroXp) : '',
  gardenInventory: r?.gardenInventory ? { ...r.gardenInventory } : {},
  flowerSeeds: r?.flowerSeeds ? { ...r.flowerSeeds } : {},
  flowerBundles: r?.flowerBundles ? { ...r.flowerBundles } : {},
  mutantCoins: r?.mutantCoins ? String(r.mutantCoins) : '',
  mutantSeeds: r?.mutantSeeds ? { ...r.mutantSeeds } : {},
  mutantSupplies: r?.mutantSupplies ? { ...r.mutantSupplies } : {},
  mutantTools: r?.mutantTools ? { ...r.mutantTools } : {},
  stockCashVnd: r?.stockCashVnd ? String(r.stockCashVnd) : '',
});

/**
 * @brief Converts a {@link RewardFormDraft} back into a compacted {@link CommunityEventReward} or `null` when empty.
 * @param d Editable form draft.
 * @return Sanitized {@link CommunityEventReward} containing only non-zero entries, or `null`.
 */
export const draftToReward = (d: RewardFormDraft): CommunityEventReward | null => {
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const out: CommunityEventReward = {};
  if (num(d.pokemonYen) > 0) out.pokemonYen = num(d.pokemonYen);
  if (num(d.towerTickets) > 0) out.towerTickets = num(d.towerTickets);
  if (num(d.pokemonBp) > 0) out.pokemonBp = num(d.pokemonBp);
  if (num(d.redBalls) > 0) out.redBalls = num(d.redBalls);
  if (num(d.greatBalls) > 0) out.greatBalls = num(d.greatBalls);
  if (num(d.ultraBalls) > 0) out.ultraBalls = num(d.ultraBalls);
  if (num(d.masterBalls) > 0) out.masterBalls = num(d.masterBalls);
  if (num(d.pokemonPotions) > 0) out.pokemonPotions = num(d.pokemonPotions);
  if (num(d.pokemonSuperPotions) > 0) out.pokemonSuperPotions = num(d.pokemonSuperPotions);
  if (num(d.pokemonRevives) > 0) out.pokemonRevives = num(d.pokemonRevives);
  if (Object.keys(d.pokemonItems).length > 0) out.pokemonItems = { ...d.pokemonItems };
  if (Object.keys(d.pokemonBerries).length > 0) out.pokemonBerries = { ...d.pokemonBerries };
  if (d.pokemonUnlockCharms.length > 0) out.pokemonUnlockCharms = [...d.pokemonUnlockCharms];
  if (d.pokemonGrants.length > 0) out.pokemonGrants = d.pokemonGrants.map((g) => ({ ...g }));

  if (num(d.gardenVnd) > 0) out.gardenVnd = num(d.gardenVnd);
  if (num(d.bistroGachaTickets) > 0) out.bistroGachaTickets = num(d.bistroGachaTickets);
  if (num(d.bistroXp) > 0) out.bistroXp = num(d.bistroXp);
  if (Object.keys(d.gardenInventory).length > 0) out.gardenInventory = { ...d.gardenInventory };
  if (Object.keys(d.flowerSeeds).length > 0) out.flowerSeeds = { ...d.flowerSeeds };
  if (Object.keys(d.flowerBundles).length > 0) out.flowerBundles = { ...d.flowerBundles };

  if (num(d.mutantCoins) > 0) out.mutantCoins = num(d.mutantCoins);
  if (Object.keys(d.mutantSeeds).length > 0) out.mutantSeeds = { ...d.mutantSeeds };
  if (Object.keys(d.mutantSupplies).length > 0) out.mutantSupplies = { ...d.mutantSupplies };
  if (Object.keys(d.mutantTools).length > 0) out.mutantTools = { ...d.mutantTools };
  if (num(d.stockCashVnd) > 0) out.stockCashVnd = num(d.stockCashVnd);

  return Object.keys(out).length > 0 ? out : null;
};

interface CatalogMapPickerProps {
  readonly label: string;
  readonly options: readonly EventCatalogItemOption[];
  readonly valueMap: Record<string, number>;
  readonly onChange: (nextMap: Record<string, number>) => void;
}

/**
 * @brief Reusable searchable key-quantity picker for appending/removing cross-game catalog entries.
 * @param props Catalog options and selected quantity record.
 * @return Compact picker element.
 */
function CatalogMapPicker({ label, options, valueMap, onChange }: CatalogMapPickerProps) {
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [qty, setQty] = useState('1');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.key.toLowerCase().includes(q),
    );
  }, [options, search]);

  const effectiveKey =
    selectedKey && filtered.some((o) => o.key === selectedKey)
      ? selectedKey
      : (filtered[0]?.key ?? '');

  const handleAdd = () => {
    if (!effectiveKey) return;
    const count = Math.max(1, Math.floor(Number(qty) || 1));
    onChange({
      ...valueMap,
      [effectiveKey]: (valueMap[effectiveKey] ?? 0) + count,
    });
  };

  return (
    <div className="space-y-1 rounded-sm border border-base-300/70 bg-base-200/20 p-1.5">
      <div className="text-[9px] font-bold opacity-80">{label}</div>
      <div className="flex flex-wrap items-center gap-1">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm..."
          className="input input-xs h-5 w-24 border-base-300 text-[9px]"
        />
        <select
          value={effectiveKey}
          onChange={(e) => setSelectedKey(e.target.value)}
          className="select select-xs h-5 min-h-0 flex-1 border-base-300 text-[9px]"
        >
          {filtered.length === 0 ? (
            <option value="">-- Không có --</option>
          ) : (
            filtered.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label} ({opt.key})
              </option>
            ))
          )}
        </select>
        <input
          type="number"
          min={1}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          className="input input-xs h-5 w-14 border-base-300 font-mono text-[9px]"
        />
        <button
          type="button"
          disabled={!effectiveKey}
          onClick={handleAdd}
          className="btn btn-xs btn-info h-5 min-h-0 px-2 text-[9px]"
        >
          + Thêm
        </button>
      </div>
      {Object.keys(valueMap).length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {Object.entries(valueMap).map(([k, v]) => {
            const meta = options.find((o) => o.key === k);
            return (
              <span key={k} className="badge badge-xs badge-outline gap-1 font-mono text-[9px]">
                <span>
                  {meta?.label ?? k} ×{v}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...valueMap };
                    delete next[k];
                    onChange(next);
                  }}
                  className="text-error font-bold"
                  title="Xóa"
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface EventRewardEditorProps {
  readonly title: string;
  readonly draft: RewardFormDraft;
  readonly onChange: (next: RewardFormDraft) => void;
  readonly catalog: EventCatalogResponse | null;
  readonly pokedexList: readonly PokemonSummary[];
}

/**
 * @brief Renders a multi-tab Cross-Game Reward Builder supporting Pokémon, Garden/Bistro/Flowers, Mutant Garden, and Stock rewards.
 * @param props Section title, draft value, change callback, and loaded game catalogs.
 * @return Structured interactive editor panel.
 */
export function EventRewardEditor({
  title,
  draft,
  onChange,
  catalog,
  pokedexList,
}: EventRewardEditorProps) {
  const [activeTab, setActiveTab] = useState<'currency' | 'pokemon' | 'farm_mutant'>('currency');
  const [dexQuery, setDexQuery] = useState('');
  const [selectedDexId, setSelectedDexId] = useState<number>(25);
  const [grantLevel, setGrantLevel] = useState('5');
  const [grantShiny, setGrantShiny] = useState(false);
  const [spawningMon, setSpawningMon] = useState(false);

  const previewParts = useMemo(() => formatRewardParts(draftToReward(draft)), [draft]);

  const dexCandidates = useMemo(() => {
    const q = dexQuery.trim().toLowerCase().replace(/^#/, '');
    const source: ReadonlyArray<{ id: number; name: string; types: string[] }> =
      pokedexList.length > 0
        ? pokedexList
        : (catalog?.pokemonStarterTemplates ?? []).map((s) => ({
            id: s.dexId,
            name: s.name,
            types: s.types,
          }));
    if (!q) return source.slice(0, 40);
    return source
      .filter((p) => p.name.toLowerCase().includes(q) || String(p.id) === q)
      .slice(0, 40);
  }, [pokedexList, catalog, dexQuery]);

  const effectiveDexId =
    dexCandidates.some((c) => c.id === selectedDexId)
      ? selectedDexId
      : (dexCandidates[0]?.id ?? 25);

  const handleAddPokemonGrant = async () => {
    if (!effectiveDexId || spawningMon) return;
    setSpawningMon(true);
    try {
      const lv = Math.max(1, Math.min(200, Math.floor(Number(grantLevel) || 5)));
      let grant: CommunityEventPokemonGrant | null = null;
      try {
        const detail = await fetchPokemonDetail(effectiveDexId);
        const statMap: Record<string, number> = {};
        for (const s of detail.stats) statMap[s.shortName.trim().toUpperCase()] = s.value;
        const baseStats = {
          hp: statMap.HP ?? 65,
          atk: statMap.ATK ?? 75,
          def: statMap.DEF ?? 65,
          spa: statMap.SPA ?? 75,
          spd: statMap.SPD ?? 65,
          spe: statMap.SPE ?? 75,
        };
        const pool = detail.moves.filter((m) => (m.power ?? 0) > 0 && m.level <= lv);
        const moves = (pool.length > 0 ? pool : detail.moves).slice(0, 4).map((m) => ({
          name: m.name,
          type: m.type ?? detail.types[0] ?? 'normal',
          category: m.category ?? 'physical',
          power: m.power ?? 40,
          accuracy: m.accuracy ?? 100,
          pp: m.pp ?? 20,
          maxPp: m.pp ?? 20,
        }));
        grant = {
          dexId: detail.id,
          name: detail.name,
          types: [...detail.types],
          baseStats,
          moves,
          level: lv,
          isShiny: grantShiny,
        };
      } catch {
        const match = dexCandidates.find((c) => c.id === effectiveDexId);
        grant = {
          dexId: effectiveDexId,
          name: match?.name ?? `pokemon-${effectiveDexId}`,
          types: match?.types ?? ['normal'],
          level: lv,
          isShiny: grantShiny,
        };
      }
      onChange({
        ...draft,
        pokemonGrants: [...draft.pokemonGrants, grant].slice(0, 6),
      });
    } finally {
      setSpawningMon(false);
    }
  };

  const toggleCharm = (charm: CommunityEventCharmKey) => {
    const exists = draft.pokemonUnlockCharms.includes(charm);
    onChange({
      ...draft,
      pokemonUnlockCharms: exists
        ? draft.pokemonUnlockCharms.filter((c) => c !== charm)
        : [...draft.pokemonUnlockCharms, charm],
    });
  };

  return (
    <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-85">{title}</span>
        <div className="join">
          {(
            [
              ['currency', 'Tiền, Vé & Bóng'],
              ['pokemon', 'Item, Berry & Tặng Pokémon'],
              ['farm_mutant', 'Nông trại, Hoa & Đột Biến'],
            ] as const
          ).map(([tabKey, tabLabel]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`btn btn-xs join-item h-5 min-h-0 px-2 text-[9px] ${
                activeTab === tabKey ? 'btn-primary' : 'btn-ghost border border-base-300'
              }`}
            >
              {tabLabel}
            </button>
          ))}
        </div>
      </div>

      {previewParts.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b border-base-300/60 pb-1.5">
          {previewParts.map((part, idx) => (
            <span key={idx} className="badge badge-xs badge-info badge-outline font-mono text-[9px]">
              {part}
            </span>
          ))}
        </div>
      )}

      {activeTab === 'currency' && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {(
            [
              ['pokemonYen', 'Pokémon ¥'],
              ['towerTickets', 'Vé Leo Tháp'],
              ['pokemonBp', 'Battle Points'],
              ['redBalls', 'Red Ball'],
              ['greatBalls', 'Great Ball'],
              ['ultraBalls', 'Ultra Ball'],
              ['masterBalls', 'Master Ball'],
              ['pokemonPotions', 'Potion'],
              ['pokemonSuperPotions', 'Super Potion'],
              ['pokemonRevives', 'Revive'],
              ['gardenVnd', 'VNĐ Nông trại'],
              ['bistroGachaTickets', 'Vé Gacha Bistro'],
              ['bistroXp', 'EXP Bistro'],
              ['mutantCoins', 'Coin Đột Biến'],
              ['stockCashVnd', 'VNĐ Chứng khoán'],
            ] as const
          ).map(([field, lbl]) => (
            <label key={field} className="space-y-0.5">
              <span className="block text-[9px] opacity-70">{lbl}</span>
              <input
                type="number"
                min={0}
                value={draft[field]}
                onChange={(e) => onChange({ ...draft, [field]: e.target.value })}
                placeholder="0"
                className="input input-xs h-6 w-full border-base-300 font-mono text-[10px]"
              />
            </label>
          ))}
        </div>
      )}

      {activeTab === 'pokemon' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <CatalogMapPicker
              label="Vật phẩm Pokémon (Đá tiến hóa, Held Item, Rare Candy, Cap, TM...)"
              options={catalog?.pokemonItems ?? []}
              valueMap={draft.pokemonItems}
              onChange={(pokemonItems) => onChange({ ...draft, pokemonItems })}
            />
            <CatalogMapPicker
              label="Trái Berry Pokémon (Oran, Sitrus, Leppa, Berry tẩy EV...)"
              options={catalog?.pokemonBerries ?? []}
              valueMap={draft.pokemonBerries}
              onChange={(pokemonBerries) => onChange({ ...draft, pokemonBerries })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-sm border border-base-300/70 bg-base-200/20 px-2 py-1.5">
            <span className="text-[9px] font-bold opacity-80">Mở khóa Charm vĩnh viễn:</span>
            {(catalog?.pokemonCharms ?? [
              { key: 'shiny-charm', label: 'Shiny Charm (3x Shiny)' },
              { key: 'exp-charm', label: 'Exp. Charm (+50% EXP)' },
              { key: 'amulet-crown', label: 'Amulet Crown (+35% ¥)' },
            ]).map((ch) => (
              <label key={ch.key} className="flex items-center gap-1 cursor-pointer text-[9px]">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-warning"
                  checked={draft.pokemonUnlockCharms.includes(ch.key)}
                  onChange={() => toggleCharm(ch.key)}
                />
                <span>{ch.label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-1 rounded-sm border border-base-300/70 bg-base-200/20 p-1.5">
            <div className="text-[9px] font-bold opacity-80">
              Tặng trực tiếp Pokémon (Tối đa 6 con mỗi gói thưởng)
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={dexQuery}
                onChange={(e) => setDexQuery(e.target.value)}
                placeholder="Tìm tên hoặc #Dex..."
                className="input input-xs h-5 w-28 border-base-300 text-[9px]"
              />
              <select
                value={effectiveDexId}
                onChange={(e) => setSelectedDexId(Number(e.target.value))}
                className="select select-xs h-5 min-h-0 flex-1 border-base-300 text-[9px]"
              >
                {dexCandidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{String(p.id).padStart(4, '0')} {p.name.toUpperCase()} ({p.types.join('/')})
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-[9px]">
                <span>Lv.</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={grantLevel}
                  onChange={(e) => setGrantLevel(e.target.value)}
                  className="input input-xs h-5 w-14 border-base-300 font-mono text-[9px]"
                />
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-[9px]">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-secondary"
                  checked={grantShiny}
                  onChange={(e) => setGrantShiny(e.target.checked)}
                />
                <span>★ Shiny</span>
              </label>
              <button
                type="button"
                disabled={spawningMon || draft.pokemonGrants.length >= 6}
                onClick={() => void handleAddPokemonGrant()}
                className="btn btn-xs btn-secondary h-5 min-h-0 px-2 text-[9px]"
              >
                {spawningMon ? '...' : '+ Thêm Pokémon'}
              </button>
            </div>
            {draft.pokemonGrants.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {draft.pokemonGrants.map((mon, idx) => (
                  <span key={`${mon.dexId}-${idx}`} className="badge badge-xs badge-secondary badge-outline gap-1 font-mono text-[9px]">
                    <span>
                      {mon.isShiny ? '★ ' : ''}#{mon.dexId} {mon.name.toUpperCase()} Lv.{mon.level ?? 5}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...draft,
                          pokemonGrants: draft.pokemonGrants.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-error font-bold"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'farm_mutant' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <CatalogMapPicker
            label="Kho Nông Trại (Hạt giống, Phân bón, Thiết bị, Vật liệu)"
            options={catalog?.gardenItems ?? []}
            valueMap={draft.gardenInventory}
            onChange={(gardenInventory) => onChange({ ...draft, gardenInventory })}
          />
          <div className="space-y-2">
            <CatalogMapPicker
              label="Hạt Giống Hoa (Flower Backyard)"
              options={catalog?.flowerSeeds ?? []}
              valueMap={draft.flowerSeeds}
              onChange={(flowerSeeds) => onChange({ ...draft, flowerSeeds })}
            />
            <CatalogMapPicker
              label="Bó Hoa Đã Thu Hoạch"
              options={catalog?.flowerBundles ?? []}
              valueMap={draft.flowerBundles}
              onChange={(flowerBundles) => onChange({ ...draft, flowerBundles })}
            />
          </div>
          <CatalogMapPicker
            label="Hạt Giống & Cây Vườn Đột Biến"
            options={catalog?.mutantSeeds ?? []}
            valueMap={draft.mutantSeeds}
            onChange={(mutantSeeds) => onChange({ ...draft, mutantSeeds })}
          />
          <div className="space-y-2">
            <CatalogMapPicker
              label="Phân Bón & Bình Xịt Đột Biến"
              options={catalog?.mutantSupplies ?? []}
              valueMap={draft.mutantSupplies}
              onChange={(mutantSupplies) => onChange({ ...draft, mutantSupplies })}
            />
            <CatalogMapPicker
              label="Dụng Cụ Hiếm Vườn Đột Biến"
              options={catalog?.mutantTools ?? []}
              valueMap={draft.mutantTools}
              onChange={(mutantTools) => onChange({ ...draft, mutantTools })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
