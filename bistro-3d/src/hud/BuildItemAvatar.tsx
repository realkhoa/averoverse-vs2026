import type { BuildAssetSpec, SurfaceCatalogItem, WallEdgeSpec } from '@averoverse-spatial';
import { Box } from 'lucide-react';
import {
  useReal3DThumbnail,
  useSurface3DThumbnail,
  useWallEdge3DThumbnail,
} from './BuildThumbnailStudio';

/**
 * @file bistro-3d/src/hud/BuildItemAvatar.tsx
 * @brief Displays cached real 3D snapshots captured from BuildAssetModel and 3D Tile/Wallpaper models.
 */

function ThumbnailImgOrPlaceholder({ thumbUrl, alt }: { thumbUrl: string | null; alt: string }) {
  if (thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt={alt}
        draggable={false}
        className="h-11 w-11 object-contain drop-shadow-md select-none pointer-events-none"
      />
    );
  }
  return (
    <div
      className="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed opacity-55"
      style={{ borderColor: 'var(--paper-line)', color: 'var(--ink-muted)' }}
      aria-hidden="true"
    >
      <Box className="h-4 w-4 animate-pulse" />
    </div>
  );
}

export function BuildItemAvatar({ item }: { item: BuildAssetSpec }) {
  const thumbUrl = useReal3DThumbnail(item.id);
  return <ThumbnailImgOrPlaceholder thumbUrl={thumbUrl} alt={item.name} />;
}

export function SurfaceItemAvatar({ surf }: { surf: SurfaceCatalogItem }) {
  const thumbUrl = useSurface3DThumbnail(surf.id);
  return <ThumbnailImgOrPlaceholder thumbUrl={thumbUrl} alt={surf.name} />;
}

export function WallEdgeItemAvatar({ wall }: { wall: WallEdgeSpec }) {
  const thumbUrl = useWallEdge3DThumbnail(wall.id);
  return <ThumbnailImgOrPlaceholder thumbUrl={thumbUrl} alt={wall.name} />;
}
