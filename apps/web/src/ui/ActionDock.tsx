interface Action {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
}

const ACTIONS: readonly Action[] = [
  { id: 'plant', label: 'Gieo hạt', hint: 'Chọn ô đất và gieo — chưa có gameplay' },
  { id: 'harvest', label: 'Thu hoạch', hint: 'Cây chín mới thu được — chưa có gameplay' },
  { id: 'cook', label: 'Nấu ăn', hint: 'Nhà hàng mở cửa ở giai đoạn sau' },
  { id: 'upgrade', label: 'Nâng cấp', hint: 'Automation cho khu vườn — giai đoạn sau' },
];

/**
 * Action dock.
 *
 * The buttons are disabled on purpose. A scaffold that ships clickable buttons
 * which silently do nothing is worse than one that says "not yet": disabled
 * controls with a reason are honest, and the moment a rule lands the same
 * button becomes the entry point.
 */
export function ActionDock() {
  return (
    <nav className="hud__dock" aria-label="Hành động">
      <ul className="hud__dock-list">
        {ACTIONS.map((action) => (
          <li key={action.id}>
            <button
              type="button"
              className="hud__action"
              disabled
              title={action.hint}
              aria-disabled="true"
            >
              {action.label}
            </button>
          </li>
        ))}
      </ul>
      <p className="hud__dock-note">
        Khung giao diện — chưa có luật chơi. Tick offline, DO SQLite và protocol đã chạy.
      </p>
    </nav>
  );
}
