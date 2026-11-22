# AveroVerse Web Client State Management

## 1. Overview & Purpose

The `@averoverse/web` state module orchestrates reactive client-side state across four primary concerns:

- **`gameplay.ts`**: Agricultural plots (24 beds), crop vegetative growth stages (seed, sprout, mature), harvesting, inventory counts, currency (Xu), cooking recipes, and NPC dialogue speech bubbles.
- **`camera.ts`**: Pan-Tilt-Zoom (PTZ) deltas, position/target state, preset animations (`overview`, `farm`, `bistro`), and keyboard hotkeys.
- **`session.ts`**: Player authentication, guest tokens, httpOnly session management, and player handle identity.
- **`ui.ts` & `config.ts`**: WebSocket connection state, diagnostics debug drawer, render quality tier, and public server configurations.

## 2. Prerequisites & Dependencies

- **Runtime**: Browser WebGL 2.0 environment, React 19.
- **Libraries**:
  - `zustand` (`^5.0.0`): Minimalist, zero-boilerplate unopinionated state management.
  - `@averoverse/protocol`: Shared types and public configuration contracts.
  - `@react-three/fiber` & `three`: 3D canvas and raycaster pointer events.

## 3. Store Interface & Actions Reference

### `useGameplayStore`

| Property / Method         | Type                           | Description                                                          |
| :------------------------ | :----------------------------- | :------------------------------------------------------------------- |
| `coins`                   | `number`                       | Player's balance in Xu currency.                                     |
| `inventory`               | `Record<CropType, number>`     | Harvested produce counts (carrot, tomato, wheat, pumpkin, berry).    |
| `plots`                   | `readonly PlotState[]`         | State array of all 24 individual soil beds.                          |
| `speechBubble`            | `SpeechBubble \| null`         | Active NPC dialogue message and expiration timer.                    |
| `notifications`           | `readonly GameNotification[]`  | Toast alerts for harvest, cook, water, and NPC events.               |
| `interactPlot(id)`        | `(id: number) => Result`       | Direct click action on a plot: harvests mature crop or waters plant. |
| `harvestAll()`            | `() => { count, coinsGained }` | Batch-harvests all mature crops across the 24 plots.                 |
| `waterAll()`              | `() => { count }`              | Batch-waters all growing seeds and sprouts to advance their stage.   |
| `cookDish()`              | `() => Result`                 | Cooks dishes at the bistro kitchen using harvested inventory.        |
| `interactWell()`          | `() => void`                   | Refills water bucket from the ancient well.                          |
| `interactCharacter(role)` | `(role) => void`               | Triggers speech dialogue for farmer, chef, waiter, or customer.      |

### `useCameraStore`

| Property / Method     | Type                       | Description                                                   |
| :-------------------- | :------------------------- | :------------------------------------------------------------ |
| `panDelta`            | `{ x: number; y: number }` | Pending ground-plane translation delta.                       |
| `tiltDelta`           | `number`                   | Pending vertical polar angle delta.                           |
| `zoomDelta`           | `number`                   | Pending dolly zoom distance delta.                            |
| `activePreset`        | `CameraPreset \| null`     | Currently active focus preset (`overview`, `farm`, `bistro`). |
| `applyPreset(preset)` | `(preset) => void`         | Lerps camera to target coordinates smoothly.                  |

## 4. Usage Examples

```tsx
import { useGameplayStore } from '../state/gameplay';

export function HarvestButton() {
  const harvestAll = useGameplayStore((state) => state.harvestAll);
  const coins = useGameplayStore((state) => state.coins);

  return <button onClick={harvestAll}>🌾 Thu hoạch tất cả (Hiện có: {coins} Xu)</button>;
}
```

```tsx
import { useGameplayStore } from '../state/gameplay';

export function InteractivePlotMesh({ plotId }: { plotId: number }) {
  const interactPlot = useGameplayStore((state) => state.interactPlot);

  return (
    <mesh
      onClick={(e) => {
        e.stopPropagation();
        interactPlot(plotId);
      }}
    >
      <boxGeometry args={[1.12, 0.14, 1.12]} />
      <meshStandardMaterial color="#4a3325" />
    </mesh>
  );
}
```

## 5. Output Structure & Schema

- `PlotState`:
  - `id`: `number` (0 to 23)
  - `row`: `number` (0 to 3)
  - `column`: `number` (0 to 5)
  - `x`: `number` (world coordinates)
  - `z`: `number` (world coordinates)
  - `crop`: `'carrot' | 'tomato' | 'wheat' | 'pumpkin' | 'berry'`
  - `stage`: `'seed' | 'sprout' | 'mature'`
  - `watered`: `boolean`
- `GameNotification`:
  - `id`: `string`
  - `text`: `string`
  - `kind`: `'harvest' | 'cook' | 'water' | 'npc' | 'info'`
  - `timestamp`: `number`

## 6. Troubleshooting & Edge Cases

- **Unresponsive 3D Clicks**: Ensure `e.stopPropagation()` is called on Three.js pointer events so parent groups or ground plane don't swallow rays.
- **State Reset on Refresh**: Client-side state is currently in-memory Zustand; cloud synchronization maps through Durable Object WebSocket envelopes.
- **Inventory Depletion During Cooking**: If cooking fails, verify inventory has at least (1 Pumpkin + 1 Berry) or (1 Carrot + 1 Tomato + 1 Wheat).
