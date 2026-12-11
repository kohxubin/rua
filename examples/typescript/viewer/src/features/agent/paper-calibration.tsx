import type { RobotState } from "hebbian-rua";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button.js";
import {
  type PaperSurface,
  paperGeometry,
  paperSurfaceSchema,
} from "../../../../agent/src/paper.js";

const capturedPointSchema = z.object({
  position: z.tuple([z.number(), z.number(), z.number()]),
});
const savedSchema = z.object({
  points: z.array(capturedPointSchema.nullable()).length(4),
});
type CapturedPoint = z.infer<typeof capturedPointSchema>;
const emptyPoints = (): (CapturedPoint | null)[] => [null, null, null, null];

export function PaperCalibration({
  state,
  armName,
  locked,
  onChange,
}: {
  state: RobotState | null;
  armName: string;
  locked: boolean;
  onChange: (paper: PaperSurface | undefined) => void;
}) {
  const storageKey = `rua.paper:v1:${location.host}:${state?.robot ?? "unknown"}:${armName}`;
  const [saved] = useState(() => {
    try {
      return savedSchema.parse(
        JSON.parse(localStorage.getItem(storageKey) ?? "null"),
      );
    } catch {
      return undefined;
    }
  });
  const [points, setPoints] = useState<(CapturedPoint | null)[]>(
    saved?.points ?? emptyPoints,
  );
  const [enabled, setEnabled] = useState(false);
  const [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const arm = state?.arms.find((a) => a.arm === armName);
  const complete = points.every((p) => p !== null);
  const parsed = complete
    ? paperSurfaceSchema.safeParse({
        arm: armName,
        robot: state?.robot ?? null,
        corners: points.map((p) => p?.position),
      })
    : null;
  const paper = parsed?.success ? parsed.data : undefined;
  const serialized = paper ? JSON.stringify(paper) : undefined;
  useEffect(() => {
    onChange(
      enabled && serialized
        ? paperSurfaceSchema.parse(JSON.parse(serialized))
        : undefined,
    );
  }, [enabled, serialized, onChange]);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ points }));
    } catch {
      /* WHY: Calibration remains usable if browser storage is unavailable. */
    }
  }, [points, storageKey]);
  const sampleAge = arm?.sampled_unix_nano
    ? now - Number(BigInt(arm.sampled_unix_nano) / 1_000_000n)
    : Infinity;
  const live = sampleAge >= -5000 && sampleAge < 5000;
  const canCapture =
    !locked &&
    live &&
    !!arm?.tool &&
    (arm.mode === "holding" || arm.mode === "disabled");
  const dimensions = paper ? paperGeometry(paper) : undefined;

  function capture(index: number) {
    if (!canCapture || !arm?.tool) return;
    const result = capturedPointSchema.safeParse(arm.tool);
    if (!result.success) {
      setNotice("The arm has no valid tool pose. Wait for live feedback.");
      return;
    }
    setPoints((previous) =>
      previous.map((p, i) => (i === index ? result.data : p)),
    );
    setDrafts((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([key]) => !key.startsWith(`${index}:`),
        ),
      ),
    );
    setEnabled(false);
    setNotice(`Corner ${index + 1} captured. Capturing does not move the arm.`);
  }

  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer font-medium">
        Paper drawing · {points.filter(Boolean).length}/4 corners
      </summary>
      <fieldset disabled={locked} className="mt-3 grid gap-3 border-0">
        <legend className="sr-only">Paper calibration for {armName}</legend>
        <p className="text-sm">
          Capture the gripper position at each corner while the mounted marker
          touches the paper. Capture corners 1 → 2 → 3 → 4 around its edge.
          These gripper positions define the drawing plane above the paper. Keep
          the base, marker mounting and paper fixed. Capturing only reads the
          current gripper pose.
        </p>
        <p className="text-sm">
          Paper map: 1 (0,0), 2 (1,0), 3 (1,1), 4 (0,1). Corners 1–2 define the
          drawing’s horizontal direction. Only gripper XYZ positions are saved.
        </p>
        <ol className="grid gap-2">
          {points.map((point, i) => {
            return (
              <li
                key={["first", "second", "third", "fourth"][i]}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-2 text-sm"
              >
                <span>
                  Corner {i + 1}: {point ? "" : "Not captured"}
                </span>
                {point &&
                  (["X", "Y", "Z"] as const).map((axis, coordinate) => {
                    const key = `${i}:${coordinate}`;
                    return (
                      <label key={axis} className="flex items-center gap-1">
                        {axis} (mm)
                        <input
                          aria-label={`Corner ${i + 1} ${axis} (mm)`}
                          className="w-24 rounded border border-input bg-background px-2 py-1"
                          type="number"
                          step="any"
                          value={
                            drafts[key] ??
                            String((point.position[coordinate] ?? 0) * 1000)
                          }
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            setDrafts((previous) => ({
                              ...previous,
                              [key]: value,
                            }));
                            setEnabled(false);
                            if (
                              value.trim() !== "" &&
                              Number.isFinite(Number(value))
                            ) {
                              setPoints((previous) =>
                                previous.map((p, index) => {
                                  if (index !== i || !p) return p;
                                  const position = [
                                    ...p.position,
                                  ] as CapturedPoint["position"];
                                  position[coordinate] = Number(value) / 1000;
                                  return { position };
                                }),
                              );
                            }
                          }}
                          onBlur={() =>
                            setDrafts((previous) => {
                              const next = { ...previous };
                              delete next[key];
                              return next;
                            })
                          }
                        />
                      </label>
                    );
                  })}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canCapture}
                  onClick={() => capture(i)}
                >
                  {point ? "Recapture" : "Capture"} corner {i + 1}
                </Button>
              </li>
            );
          })}
        </ol>
        {!canCapture && !locked && (
          <p role="status" className="text-sm">
            Capture requires live tool feedback and an arm that is holding or
            disabled.
          </p>
        )}
        {parsed && !parsed.success && (
          <p role="alert">{parsed.error.issues[0]?.message}</p>
        )}
        {dimensions && (
          <p className="text-sm">
            Surface ready: approximately {(dimensions.width * 1000).toFixed(1)}{" "}
            × {(dimensions.height * 1000).toFixed(1)} mm. Gripper lifts follow
            the surface normal.
          </p>
        )}
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={enabled && !!paper}
            disabled={!paper || locked}
            onChange={(event) => setEnabled(event.currentTarget.checked)}
          />
          Use this paper surface for the next task
        </label>
        <p className="text-sm">
          Saved corners stay in this browser for this robot. Recheck them after
          reconnecting. Select the surface and enter a drawing task below.
        </p>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setPoints(emptyPoints());
            setDrafts({});
            setEnabled(false);
            setNotice("Paper corners cleared.");
          }}
        >
          Clear corners
        </Button>
        <p role="status" className="empty:hidden text-sm">
          {notice}
        </p>
      </fieldset>
    </details>
  );
}
