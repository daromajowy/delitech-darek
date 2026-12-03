import type { FloorPlan, PlanVertex, RoomPlanArea } from './model';
import { polygonBounds, roomVertices } from './room-geometry';

export interface PlanReviewFocus extends FloorPlan {
  revision: number;
  roomIds: string[];
  pointIds: string[];
  roomEffects?: Record<string, string[]>;
}

/** Fit actual, sheet-local room outlines and source markers in one viewport. */
export function reviewCamera(areas: RoomPlanArea[], markers: PlanVertex[], viewport: { width: number; height: number }, pageWidth: number, pageHeight: number, fit: number) {
  const vertices = areas.flatMap(roomVertices).concat(markers).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!vertices.length || fit <= 0) return undefined;
  const bounds = polygonBounds(vertices);
  const width = Math.max(1, viewport.width - 80);
  const height = Math.max(1, viewport.height - 100);
  const scale = Math.min(width / Math.max(1, bounds.width * pageWidth), height / Math.max(1, bounds.height * pageHeight));
  return {
    zoom: Math.min(areas.length ? 7 : 3.2, scale / fit),
    centerX: bounds.x + bounds.width / 2,
    centerY: bounds.y + bounds.height / 2,
  };
}
