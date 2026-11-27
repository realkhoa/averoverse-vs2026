import { useState } from 'react';
import { Sprout, Droplets, Sun } from 'lucide-react';

/**
 * @file src/pages/Garden.tsx
 * @brief AveroVerse.Web Garden module built with React and DaisyUI.
 */

interface GardenPlot {
  /** Plot identifier. */
  id: string;
  /** Plant name. */
  plant: string;
  /** Current moisture percentage (0-100). */
  moisture: number;
  /** Growth stage label. */
  stage: string;
}

const INITIAL_PLOTS: GardenPlot[] = [
  { id: 'p1', plant: 'Pennywort (Centella)', moisture: 78, stage: 'Mature' },
  { id: 'p2', plant: 'Sweet Basil', moisture: 62, stage: 'Flowering' },
  { id: 'p3', plant: 'Cherry Tomato', moisture: 45, stage: 'Seedling' },
];

/**
 * @brief Renders the AveroVerse.Web Garden management skeleton with DaisyUI cards.
 * @return Garden module JSX element.
 */
export function Garden() {
  const [plots, setPlots] = useState<GardenPlot[]>(INITIAL_PLOTS);

  /**
   * @brief Increases moisture level for a specific garden plot.
   * @param id Target plot ID.
   */
  const waterPlot = (id: string) => {
    setPlots((prev) =>
      prev.map((plot) =>
        plot.id === id ? { ...plot, moisture: Math.min(100, plot.moisture + 15) } : plot,
      ),
    );
  };

  return (
    <div className="flex h-full flex-col bg-base-100 p-4 gap-4 overflow-y-auto">
      <div className="flex items-center justify-between border-b border-base-300 pb-2">
        <div className="flex items-center gap-2">
          <Sprout className="h-4 w-4 text-success" />
          <h2 className="text-sm font-semibold">AveroVerse Garden</h2>
        </div>
        <div className="flex items-center gap-1 text-xs opacity-75">
          <Sun className="h-3.5 w-3.5 text-warning" />
          <span>27°C · Sunny</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {plots.map((plot) => (
          <div key={plot.id} className="card card-compact bg-base-200 border border-base-300">
            <div className="card-body gap-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-xs">{plot.plant}</h3>
                <span className="badge badge-success badge-outline badge-xs">{plot.stage}</span>
              </div>
              <div className="text-[11px] opacity-75">Moisture: {plot.moisture}%</div>
              <progress className="progress progress-success w-full" value={plot.moisture} max={100} />
              <div className="card-actions justify-end pt-1">
                <button className="btn btn-xs btn-primary gap-1" onClick={() => waterPlot(plot.id)}>
                  <Droplets className="h-3 w-3" />
                  <span>Water</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
