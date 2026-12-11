// CONSTRAINT: Vitest provides DOM APIs for the calibration controls.
// @vitest-environment jsdom

import { robotStateSchema } from "hebbian-rua";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stateMessage } from "../../../../typescript-client/tests/server-fakes.js";
import type { PaperSurface } from "../../agent/src/paper.js";
import { PaperCalibration } from "../src/features/agent/paper-calibration.js";

let view: HTMLDivElement;
let root: Root;
let selected: PaperSurface | undefined;
const onChange = (paper: PaperSurface | undefined) => {
  selected = paper;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  view = document.createElement("div");
  document.body.append(view);
  root = createRoot(view);
  selected = undefined;
});
afterEach(async () => {
  await act(async () => root.unmount());
  view.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function render(position: number[], stale = false, locked = false) {
  const message = stateMessage([
    { sampledAt: Date.now() / 1000 - (stale ? 20 : 0) },
  ]);
  const state = robotStateSchema.parse({
    ...message.state,
    arms: message.state.arms.map((arm) => ({
      ...arm,
      tool: {
        position,
        quaternion: [0, 0, 0, 1],
        model_points: [],
        orientation: {
          approach: [0, 0, -1],
          radians_from_down: 0,
          jaw_yaw_radians: 0,
          jaw_yaw_reference: "world_x",
          goal: null,
        },
      },
    })),
  });
  await act(async () =>
    root.render(
      createElement(PaperCalibration, {
        state,
        armName: "follower",
        locked,
        onChange,
      }),
    ),
  );
}
function capture(index: number) {
  const button = Array.from(view.querySelectorAll("button")).find((b) =>
    b.textContent?.includes(`corner ${index}`),
  );
  if (!button) throw new Error("Missing capture button");
  return button;
}
function toggle() {
  const input = view.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) throw new Error("Missing paper toggle");
  return input;
}

test("captures four measured corners and only supplies the surface after explicit selection", async () => {
  const corners = [
    [0.1, 0, 0.02],
    [0.3, 0, 0.02],
    [0.3, 0.2, 0.02],
    [0.1, 0.2, 0.02],
  ];
  for (const [i, point] of corners.entries()) {
    await render(point);
    await act(async () => capture(i + 1).click());
  }
  expect(view.textContent).toContain("Surface ready");
  expect(selected).toBeUndefined();
  await act(async () => toggle().click());
  expect(selected?.corners).toEqual(corners);
  expect(selected).not.toHaveProperty("quaternion");
  expect(
    JSON.parse(
      localStorage.getItem(`rua.paper:v1:${location.host}:unknown:follower`) ??
        "null",
    ).points[0],
  ).toEqual({ position: corners[0] });
  await act(async () => capture(1).click());
  expect(selected).toBeUndefined();
});

test("stale feedback and an active run prevent capturing", async () => {
  await render([0.1, 0, 0.02], true);
  expect(capture(1).disabled).toBe(true);
  await render([0.1, 0, 0.02], false, true);
  expect(capture(1).disabled).toBe(true);
});
