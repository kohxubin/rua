import { z } from "zod";

const vectorSchema = z.tuple([z.number(), z.number(), z.number()]);
type Vector = z.infer<typeof vectorSchema>;
const add = (a: Vector, b: Vector): Vector => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
const scale = (a: Vector, k: number): Vector => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: Vector, b: Vector): Vector => add(a, scale(b, -1));
const dot = (a: Vector, b: Vector) =>
  a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a: Vector) => Math.hypot(...a);

const paperDraftSchema = z.object({
  arm: z.string().min(1),
  robot: z.string().nullable(),
  corners: z.tuple([vectorSchema, vectorSchema, vectorSchema, vectorSchema]),
});
export type PaperSurface = z.infer<typeof paperDraftSchema>;

export function paperGeometry(paper: PaperSurface) {
  const [a, b, c, d] = paper.corners;
  const x = sub(b, a);
  const diagonal = sub(d, a);
  const n = cross(x, diagonal);
  if (length(n) < 0.0001)
    throw new Error(
      "Corners must enclose a paper surface at least 10 mm across.",
    );
  const normal = scale(n, (n[2] < 0 ? -1 : 1) / length(n));
  if (normal[2] < 0.5)
    throw new Error(
      "Use a paper surface facing upward, tilted less than 60 degrees.",
    );
  if (Math.abs(dot(sub(c, a), normal)) > 0.002)
    throw new Error(
      "Corners are more than 2 mm out of plane. Recapture them at the same contact height.",
    );
  for (let i = 0; i < 4; i++) {
    const p = paper.corners[i] as Vector;
    const q = paper.corners[(i + 1) % 4] as Vector;
    const r = paper.corners[(i + 2) % 4] as Vector;
    if (length(sub(q, p)) < 0.01 || dot(cross(sub(q, p), sub(r, q)), n) <= 0)
      throw new Error(
        "Capture four distinct corners in order around the paper, without crossing edges.",
      );
  }
  const corners = paper.corners.map((p) =>
    sub(p, scale(normal, dot(sub(p, a), normal))),
  );
  return {
    normal,
    corners,
    width: (length(x) + length(sub(c, d))) / 2,
    height: (length(diagonal) + length(sub(c, b))) / 2,
  };
}

export const paperSurfaceSchema = paperDraftSchema.superRefine((paper, ctx) => {
  try {
    paperGeometry(paper);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

export function paperInstructions(paper: PaperSurface): string {
  return `\n\nPaper corner gripper coordinates (world frame, meters), in order: ${JSON.stringify(paper.corners)}.`;
}
