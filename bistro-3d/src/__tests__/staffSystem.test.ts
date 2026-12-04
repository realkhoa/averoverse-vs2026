import { describe, expect, it } from 'vitest';
import {
  assignStaffToSlot,
  awardStaffXp,
  computeRosterCap,
  createInitialRestaurantState,
  dismissStaffMember,
  ensureStaffRecruitmentPool,
  getBaristaSlotCapacity,
  getChefSlotCapacity,
  getRestaurantState,
  getWaiterSlotCapacity,
  hireStaffCandidate,
  promoteStaffMember,
  refreshStaffCandidates,
  STAFF_EXHAUSTED_THRESHOLD,
  STAFF_RANK_META,
  STAFF_RESTED_THRESHOLD,
  STAFF_SYSTEM_VERSION,
  stepRestaurantSimulation,
  toggleAutoRotateStaff,
  trainStaffMember,
} from '@averoverse-restaurant';

describe('Workforce v2 Staff System', () => {
  it('performs clean v2 reset migration for legacy saves without staffSystemVersion >= 2', () => {
    const legacyRaw = {
      level: 5,
      xp: 40,
      rating: 4.8,
      staffRoster: [
        {
          id: 'legacy-1',
          templateId: 'chef_ssr_lumiere',
          name: 'Old Gacha Chef',
          role: 'chef',
          rarity: 'SSR',
          stars: 5,
          level: 10,
          assigned: true,
        },
      ],
    } as unknown as Parameters<typeof getRestaurantState>[0];

    const migrated = getRestaurantState(legacyRaw);
    expect(migrated.staffSystemVersion).toBe(STAFF_SYSTEM_VERSION);
    expect(migrated.autoRotateStaff).toBe(true);
    expect(migrated.staffRoster.length).toBe(4);
    expect(migrated.staffRoster.filter((s) => s.role === 'chef').length).toBe(1);
    expect(migrated.staffRoster.filter((s) => s.role === 'barista').length).toBe(1);
    expect(migrated.staffRoster.filter((s) => s.role === 'waiter').length).toBe(2);
    expect(migrated.staffRoster.every((s) => s.energy === 100 && s.rank === 1)).toBe(true);
    expect(migrated.level).toBe(5);
  });

  it('scales roster cap beyond 4 with floor expansion and restaurant level', () => {
    expect(computeRosterCap(1, 0)).toBe(8);
    expect(computeRosterCap(10, 1)).toBe(16);
    expect(computeRosterCap(20, 3)).toBe(32);
    expect(computeRosterCap(20, 3)).toBeGreaterThan(computeRosterCap(1, 0));
  });

  it('enforces 3-role separation (chef=stove, barista=drinkBar, waiter=register) and routes orders strictly', () => {
    const base = createInitialRestaurantState();
    expect(getChefSlotCapacity(base)).toBe(2);
    expect(getBaristaSlotCapacity(base)).toBe(1);
    expect(getWaiterSlotCapacity(base)).toBe(4);

    // Reject cross-role assignment
    expect(assignStaffToSlot(base, 'init_bar_1', 0, 'staff-start-chef-1').ok).toBe(false);
    expect(assignStaffToSlot(base, 'init_stove_1', 1, 'staff-start-barista-1').ok).toBe(false);
    expect(assignStaffToSlot(base, 'init_reg_1', 2, 'staff-start-barista-1').ok).toBe(false);

    // Food order -> chef; Drink order -> barista
    const queuedState = {
      ...base,
      spawnCooldownSec: 99,
      orders: [
        {
          id: 'ord-food',
          tableId: base.tables[0].id,
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 85_000,
          status: 'queued' as const,
          cookProgressSec: 0,
          cookDurationSec: 4,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
        {
          id: 'ord-drink',
          tableId: base.tables[1].id,
          tableIndex: 2,
          dishId: 'tra_dao_cam_sa',
          dishName: 'Trà Đào Cam Sả',
          priceVnd: 55_000,
          status: 'queued' as const,
          cookProgressSec: 0,
          cookDurationSec: 3,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
      ],
    };

    const stepped = stepRestaurantSimulation(queuedState, 0.5, 1_000_000, false, () => 0.5);
    const foodOrd = stepped.state.orders.find((o) => o.id === 'ord-food')!;
    const drinkOrd = stepped.state.orders.find((o) => o.id === 'ord-drink')!;
    expect(foodOrd.status).toBe('cooking');
    expect(foodOrd.chefId).toBe('staff-start-chef-1');
    expect(drinkOrd.status).toBe('cooking');
    expect(drinkOrd.chefId).toBe('staff-start-barista-1');
  });

  it('supports transparent recruitment board refresh, hiring, training, promotion, and dismissal', () => {
    const base = ensureStaffRecruitmentPool(createInitialRestaurantState(), 1, 'unit-seed');
    const pool = base.recruitmentPool!;
    expect(pool.candidates.length).toBe(6);
    expect(pool.candidates.some((c) => c.role === 'chef')).toBe(true);
    expect(pool.candidates.some((c) => c.role === 'barista')).toBe(true);
    expect(pool.candidates.some((c) => c.role === 'waiter')).toBe(true);

    // Refresh board deducts VND and produces a new batch
    const refreshed = refreshStaffCandidates(base, 5_000_000, 1, 'unit-seed');
    expect(refreshed.ok).toBe(true);
    expect(refreshed.nextBalanceVnd).toBeLessThan(5_000_000);
    expect(refreshed.state.recruitmentPool?.refreshCount).toBe(1);

    // Hire a candidate
    const targetCand = refreshed.state.recruitmentPool!.candidates[0]!;
    const hiredRes = hireStaffCandidate(refreshed.state, 10_000_000, targetCand.candidateId);
    expect(hiredRes.ok).toBe(true);
    expect(hiredRes.hired?.name).toBe(targetCand.name);
    expect(hiredRes.state.staffRoster.length).toBe(5);
    expect(hiredRes.nextBalanceVnd).toBe(10_000_000 - targetCand.hireCostVnd);

    // Train speed stat
    const staffId = hiredRes.hired!.id;
    const beforeSpeed = hiredRes.hired!.stats.speed;
    const trained = trainStaffMember(hiredRes.state, 10_000_000, staffId, 'speed');
    expect(trained.ok).toBe(true);
    expect(trained.state.staffRoster.find((s) => s.id === staffId)!.stats.speed).toBeGreaterThan(
      beforeSpeed,
    );

    // Level up via XP and promote Rank 1 -> Rank 2
    const targetRank = trained.state.staffRoster.find((s) => s.id === staffId)!.rank;
    if (targetRank < 4) {
      const reqLvl = STAFF_RANK_META[targetRank].promoteAtLevel ?? 10;
      const leveledRoster = trained.state.staffRoster.map((m) =>
        m.id === staffId ? awardStaffXp({ ...m, level: Math.max(m.level, reqLvl) }, 50) : m,
      );
      const promoted = promoteStaffMember(
        { ...trained.state, staffRoster: leveledRoster },
        50_000_000,
        staffId,
      );
      expect(promoted.ok).toBe(true);
      expect(promoted.state.staffRoster.find((s) => s.id === staffId)!.rank).toBe(targetRank + 1);
    }

    // Dismissing the newly hired extra member succeeds, but dismissing the last barista is blocked
    const dismissed = dismissStaffMember(trained.state, staffId);
    expect(dismissed.ok).toBe(true);
    expect(dismissed.state.staffRoster.length).toBe(4);

    const dismissLastBarista = dismissStaffMember(dismissed.state, 'staff-start-barista-1');
    expect(dismissLastBarista.ok).toBe(false);
  });

  it('drains on-duty stamina, recovers off-duty stamina, and auto-rotates exhausted idle staff', () => {
    const base = createInitialRestaurantState();
    const restedBackupChef = {
      id: 'chef-backup-fresh',
      name: 'Bếp Dự Bị Hùng',
      role: 'chef' as const,
      rank: 2 as const,
      avatar: '👨‍🍳',
      appearanceSeed: 888,
      level: 3,
      xp: 0,
      energy: STAFF_RESTED_THRESHOLD + 15,
      stats: { speed: 45, technique: 45, hospitality: 35, stamina: 50 },
      trainCount: 0,
      traits: ['wok_master' as const],
      hireCostVnd: 850_000,
      cycleSalaryVnd: 180_000,
      assigned: false,
      station: null,
      unpaid: false,
      busyOrderId: null,
    };

    // Starter chef is exhausted (< 25%) and idle at stove slot 0
    const tiredState = {
      ...base,
      spawnCooldownSec: 99,
      autoRotateStaff: true,
      staffRoster: [
        ...base.staffRoster.map((s) =>
          s.id === 'staff-start-chef-1'
            ? { ...s, energy: STAFF_EXHAUSTED_THRESHOLD - 5, busyOrderId: null }
            : s,
        ),
        restedBackupChef,
      ],
    };

    const rotated = stepRestaurantSimulation(tiredState, 1, 1_000_000, false, () => 0.5);
    const oldChef = rotated.state.staffRoster.find((s) => s.id === 'staff-start-chef-1')!;
    const newChef = rotated.state.staffRoster.find((s) => s.id === 'chef-backup-fresh')!;
    expect(oldChef.assigned).toBe(false);
    expect(oldChef.station).toBeNull();
    expect(newChef.assigned).toBe(true);
    expect(newChef.station).toEqual({ itemUid: 'init_stove_1', slotIndex: 0 });

    // Next tick: benched oldChef recovers energy while active newChef drains slightly
    const afterRest = stepRestaurantSimulation(rotated.state, 2, 1_000_000, false, () => 0.5);
    const oldChefAfter = afterRest.state.staffRoster.find((s) => s.id === 'staff-start-chef-1')!;
    const newChefAfter = afterRest.state.staffRoster.find((s) => s.id === 'chef-backup-fresh')!;
    expect(oldChefAfter.energy).toBeGreaterThan(oldChef.energy);
    expect(newChefAfter.energy).toBeLessThan(newChef.energy);

    // Toggle autoRotateStaff flips cleanly
    const toggled = toggleAutoRotateStaff(afterRest.state);
    expect(toggled.autoRotateStaff).toBe(false);
  });
});
