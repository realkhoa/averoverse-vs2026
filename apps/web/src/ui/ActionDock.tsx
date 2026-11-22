/**
 * @file ActionDock.tsx
 * @brief Interactive bottom action dock providing fast farm and kitchen shortcuts.
 * @details Connects buttons directly to the reactive gameplay store: water all crops,
 * harvest all mature produce, cook recipes at the restaurant, and draw well water.
 */

import { useGameplayStore } from '../state/gameplay';

/**
 * @brief Interactive action dock component for rapid farm management.
 * @return React JSX navigation dock.
 */
export function ActionDock() {
  const harvestAll = useGameplayStore((state) => state.harvestAll);
  const waterAll = useGameplayStore((state) => state.waterAll);
  const cookDish = useGameplayStore((state) => state.cookDish);
  const interactWell = useGameplayStore((state) => state.interactWell);

  const plots = useGameplayStore((state) => state.plots);
  const matureCount = plots.filter((p) => p.stage === 'mature').length;
  const growingCount = plots.filter((p) => p.stage !== 'mature').length;

  return (
    <nav className="hud__dock" aria-label="Hành động nông trại & quán ăn">
      <ul className="hud__dock-list">
        <li>
          <button
            type="button"
            className="hud__action hud__action--primary"
            onClick={harvestAll}
            title={`Thu hoạch nhanh tất cả cây chín (+${matureCount} luống)`}
          >
            🌾 Thu hoạch ({matureCount})
          </button>
        </li>
        <li>
          <button
            type="button"
            className="hud__action"
            onClick={waterAll}
            title={`Tưới nước thúc đẩy ${growingCount} luống cây lớn nhanh`}
          >
            💧 Tưới nước ({growingCount})
          </button>
        </li>
        <li>
          <button
            type="button"
            className="hud__action"
            onClick={cookDish}
            title="Đầu bếp chế biến nông sản thành món ăn hảo hạng và bán thu xu"
          >
            👨‍🍳 Nấu ăn (+Xu)
          </button>
        </li>
        <li>
          <button
            type="button"
            className="hud__action"
            onClick={interactWell}
            title="Múc nước ngọt lành từ giếng cổ"
          >
            🚰 Múc nước
          </button>
        </li>
      </ul>
      <p className="hud__dock-note">
        💡 Bạn có thể click trực tiếp vào từng ô đất, giếng nước, thùng gỗ hoặc nhân vật 3D trên màn
        hình!
      </p>
    </nav>
  );
}
