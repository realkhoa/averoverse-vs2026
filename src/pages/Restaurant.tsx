import { useState } from 'react';
import { UtensilsCrossed, Plus } from 'lucide-react';

/**
 * @file src/pages/Restaurant.tsx
 * @brief AveroVerse.Web Restaurant module built with React and DaisyUI.
 */

interface MenuItem {
  /** Menu item ID. */
  id: string;
  /** Dish name. */
  name: string;
  /** Category label. */
  category: string;
  /** Price in USD. */
  price: number;
}

const MENU_ITEMS: MenuItem[] = [
  { id: 'r1', name: 'Pho Bo Dac Biet', category: 'Main', price: 14.5 },
  { id: 'r2', name: 'Banh Mi Thit Nuong', category: 'Starter', price: 8.0 },
  { id: 'r3', name: 'Ca Phe Sua Da', category: 'Drink', price: 4.5 },
];

/**
 * @brief Renders the AveroVerse.Web Restaurant order skeleton with DaisyUI table and summary.
 * @return Restaurant module JSX element.
 */
export function Restaurant() {
  const [orderCount, setOrderCount] = useState<Record<string, number>>({ r1: 1 });

  /**
   * @brief Increments quantity of a dish in the current table order.
   * @param id Menu item ID.
   */
  const addItem = (id: string) => {
    setOrderCount((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  };

  const total = MENU_ITEMS.reduce((sum, item) => sum + item.price * (orderCount[item.id] ?? 0), 0);

  return (
    <div className="flex h-full flex-col bg-base-100 p-4 gap-3 overflow-y-auto">
      <div className="flex items-center justify-between border-b border-base-300 pb-2">
        <div className="flex items-center gap-2">
          <UtensilsCrossed className="h-4 w-4 text-warning" />
          <h2 className="text-sm font-semibold">AveroVerse Restaurant</h2>
        </div>
        <span className="badge badge-warning badge-sm">Table 04 · Total ${total.toFixed(2)}</span>
      </div>

      <table className="table table-xs w-full bg-base-200 rounded-box">
        <thead>
          <tr>
            <th>Dish</th>
            <th>Category</th>
            <th>Price</th>
            <th>Qty</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {MENU_ITEMS.map((item) => (
            <tr key={item.id}>
              <td className="font-medium">{item.name}</td>
              <td>
                <span className="badge badge-ghost badge-xs">{item.category}</span>
              </td>
              <td>${item.price.toFixed(2)}</td>
              <td className="font-mono">{orderCount[item.id] ?? 0}</td>
              <td className="text-right">
                <button className="btn btn-xs btn-primary gap-1" onClick={() => addItem(item.id)}>
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
