import { expect, test } from "vitest";
import { type PaperSurface, paperSurfaceSchema } from "../src/paper.js";

const paper: PaperSurface = {
  arm: "follower",
  robot: null,
  corners: [
    [0.1, -0.1, 0.02],
    [0.3, -0.1, 0.02],
    [0.3, 0.1, 0.02],
    [0.1, 0.1, 0.02],
  ],
};

test("rejects crossed, repeated, nonplanar and nonfinite captures", () => {
  const [a, b, c, d] = paper.corners;
  for (const corners of [
    [a, c, b, d],
    [a, a, c, d],
    [a, b, [0.3, 0.1, 0.04], d],
    [a, b, [NaN, 0, 0], d],
  ]) {
    expect(paperSurfaceSchema.safeParse({ ...paper, corners }).success).toBe(
      false,
    );
  }
});
