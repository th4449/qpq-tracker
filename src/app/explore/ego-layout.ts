// Pure layout helpers for the Explore page's canvas graph. Keeping the
// geometry separate from drawing makes dense-hub behavior deterministic and
// testable without a browser or canvas implementation.

export type EgoLayoutSide = "center" | "left" | "right";

export type EgoLayoutPosition = {
  x: number;
  y: number;
  r: number;
  side: EgoLayoutSide;
  labelX: number;
  labelY: number;
  maxLabelWidth: number;
};

const MIN_CANVAS_HEIGHT = 440;
const ROW_GAP = 40;
const VERTICAL_PADDING = 36;

/**
 * Give every row enough vertical room for its node and label. Neighbors are
 * split across two columns, so 25 neighbors require 13 rows rather than 25.
 */
export function getEgoCanvasHeight(nodeCount: number): number {
  const neighborCount = Math.max(0, nodeCount - 1);
  const rows = Math.ceil(neighborCount / 2);
  return Math.max(MIN_CANVAS_HEIGHT, rows * ROW_GAP + VERTICAL_PADDING * 2);
}

function rowY(index: number, count: number, height: number): number {
  if (count <= 1) return height / 2;
  const availableHeight = height - VERTICAL_PADDING * 2;
  return VERTICAL_PADDING + (availableHeight * index) / (count - 1);
}

/**
 * Lay neighbors out in two labeled columns around a central hub. Labels face
 * outward into reserved whitespace, while links occupy the middle channel.
 * This avoids the label collisions produced by a single circular ring.
 */
export function buildEgoLayout(
  nodeIds: string[],
  centerId: string,
  width: number,
  height: number
): Map<string, EgoLayoutPosition> {
  const positions = new Map<string, EgoLayoutPosition>();
  const centerX = width / 2;
  const centerY = height / 2;

  positions.set(centerId, {
    x: centerX,
    y: centerY,
    r: 24,
    side: "center",
    labelX: centerX,
    labelY: centerY + 43,
    maxLabelWidth: Math.max(100, width - 64),
  });

  const neighbors = nodeIds.filter((id) => id !== centerId);
  const leftIds = neighbors.filter((_, index) => index % 2 === 0);
  const rightIds = neighbors.filter((_, index) => index % 2 === 1);
  const sideInset = Math.min(260, Math.max(92, width * 0.28));
  const labelGap = 18;
  const maxLabelWidth = Math.max(56, sideInset - labelGap - 12);

  leftIds.forEach((id, index) => {
    const y = rowY(index, leftIds.length, height);
    positions.set(id, {
      x: sideInset,
      y,
      r: 11,
      side: "left",
      labelX: sideInset - labelGap,
      labelY: y + 4,
      maxLabelWidth,
    });
  });

  rightIds.forEach((id, index) => {
    const y = rowY(index, rightIds.length, height);
    positions.set(id, {
      x: width - sideInset,
      y,
      r: 11,
      side: "right",
      labelX: width - sideInset + labelGap,
      labelY: y + 4,
      maxLabelWidth,
    });
  });

  return positions;
}
