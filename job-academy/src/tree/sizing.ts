// Bubble sizing — CLAUDE.md §5.6: bubble area ∝ size, not radius. Used by both
// the SkillNode renderer and the layout algorithm so visual size and spacing
// stay consistent.

export const MIN_SKILL_RADIUS = 16;
export const MAX_SKILL_RADIUS = 45;

export function sizeToRadius(size: number, scaleFactor: number): number {
  const maxArea = Math.PI * MAX_SKILL_RADIUS * MAX_SKILL_RADIUS;
  const area = (size / scaleFactor) * maxArea;
  return Math.max(MIN_SKILL_RADIUS, Math.sqrt(area / Math.PI));
}
