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
const MIN_VERTICAL_GAP = 32;

/**
 * Give every row enough vertical room for its node and label. Neighbors are
 * split across two columns, so 25 neighbors require 13 rows rather than 25.
 */
export function getEgoCanvasHeight(nodeCount: number): number {
  const neighborCount = Math.max(0, nodeCount - 1);
  const rows = Math.ceil(neighborCount / 2);
  return Math.max(MIN_CANVAS_HEIGHT, rows * ROW_GAP + VERTICAL_PADDING * 2);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(value: string): number {
  return hashString(value) / 0xffffffff;
}

/**
 * Distribute a side's nodes with irregular but collision-safe vertical gaps.
 * The slack above, below, and between nodes is divided using deterministic
 * weights so the graph feels organic without jumping around between renders.
 */
function organicYPositions(ids: string[], height: number, seed: string): number[] {
  if (ids.length === 0) return [];
  if (ids.length === 1) {
    const offset = (seededUnit(`${seed}:${ids[0]}:single-y`) - 0.5) * height * 0.22;
    return [height / 2 + offset];
  }

  const availableHeight = height - VERTICAL_PADDING * 2;
  const minimumGap = Math.min(
    ROW_GAP,
    Math.max(MIN_VERTICAL_GAP, availableHeight / (ids.length - 1) - 12)
  );
  const slack = Math.max(0, availableHeight - minimumGap * (ids.length - 1));
  const weights = Array.from({ length: ids.length + 1 }, (_, index) => {
    return 0.35 + seededUnit(`${seed}:vertical-space:${index}`) * 1.3;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const positions: number[] = [];

  let y = VERTICAL_PADDING + (slack * weights[0]) / totalWeight;
  positions.push(y);
  for (let index = 1; index < ids.length; index += 1) {
    y += minimumGap + (slack * weights[index]) / totalWeight;
    positions.push(y);
  }

  return positions;
}

/**
 * Scatter neighbors organically around a central hub. Positions are seeded by
 * node IDs, so they feel irregular but remain stable between redraws. Labels
 * still face outward and vertical gaps have a hard minimum, preserving the
 * readability guarantees that the old single-ring layout lacked.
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

  const neighbors = nodeIds
    .filter((id) => id !== centerId)
    .sort(
      (leftId, rightId) =>
        hashString(`${centerId}:organic-order:${leftId}`) -
        hashString(`${centerId}:organic-order:${rightId}`)
    );
  const leftIds = neighbors.filter((_, index) => index % 2 === 0);
  const rightIds = neighbors.filter((_, index) => index % 2 === 1);
  const leftYPositions = organicYPositions(leftIds, height, `${centerId}:left`);
  const rightYPositions = organicYPositions(rightIds, height, `${centerId}:right`);

  const centerClearance = Math.max(58, Math.min(96, width * 0.12));
  const outerX = Math.min(centerX - centerClearance, Math.max(92, width * 0.22));
  const innerX = Math.max(outerX, centerX - centerClearance);
  const xRange = Math.max(0, innerX - outerX);
  const minimumHubDistance = Math.max(82, Math.min(108, width * 0.17));
  const labelGap = 18;

  leftIds.forEach((id, index) => {
    const y = leftYPositions[index];
    let x = outerX + xRange * seededUnit(`${centerId}:${id}:left-x`);
    const verticalDistance = Math.abs(y - centerY);
    const requiredHorizontalDistance = Math.sqrt(
      Math.max(0, minimumHubDistance ** 2 - verticalDistance ** 2)
    );
    x = Math.min(x, centerX - requiredHorizontalDistance);
    x = Math.max(outerX, x);
    const maxLabelWidth = Math.max(56, x - labelGap - 12);

    positions.set(id, {
      x,
      y,
      r: 11,
      side: "left",
      labelX: x - labelGap,
      labelY: y + 4,
      maxLabelWidth,
    });
  });

  rightIds.forEach((id, index) => {
    const y = rightYPositions[index];
    let x = width - (outerX + xRange * seededUnit(`${centerId}:${id}:right-x`));
    const verticalDistance = Math.abs(y - centerY);
    const requiredHorizontalDistance = Math.sqrt(
      Math.max(0, minimumHubDistance ** 2 - verticalDistance ** 2)
    );
    x = Math.max(x, centerX + requiredHorizontalDistance);
    x = Math.min(width - outerX, x);
    const maxLabelWidth = Math.max(56, width - x - labelGap - 12);

    positions.set(id, {
      x,
      y,
      r: 11,
      side: "right",
      labelX: x + labelGap,
      labelY: y + 4,
      maxLabelWidth,
    });
  });

  return positions;
}
