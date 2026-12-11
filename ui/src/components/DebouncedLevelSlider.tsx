import { useEffect, useRef, useState } from "preact/hooks";

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  presets?: readonly number[];
  presetScale?: number;
  formatValue: (val: number) => string;
  onCommit: (val: number) => void | Promise<void>;
  testId?: string;
}

export function DebouncedLevelSlider({
  label,
  value,
  min,
  max,
  step,
  disabled = false,
  presets,
  presetScale = 1,
  formatValue,
  onCommit,
  testId,
}: Props) {
  const clampVal = (v: number) => Math.max(min, Math.min(max, v));
  const [localVal, setLocalVal] = useState<number>(() => clampVal(value));

  const draggingRef = useRef(false);
  const committedOnPointerUpRef = useRef(false);
  const latestValRef = useRef(localVal);
  const debounceTimerRef = useRef<number | null>(null);
  const globalUpCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!draggingRef.current && debounceTimerRef.current === null) {
      const clamped = clampVal(value);
      setLocalVal(clamped);
      latestValRef.current = clamped;
    }
  }, [value, min, max]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (globalUpCleanupRef.current) {
        globalUpCleanupRef.current();
      }
    };
  }, []);

  const commitValue = (next: number) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clamped = clampVal(next);
    const rounded = step < 1 ? Number(clamped.toFixed(2)) : Math.round(clamped);
    void onCommit(rounded);
  };

  const scheduleDebounced = (next: number) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      commitValue(next);
    }, 300);
  };

  const handlePointerDown = () => {
    draggingRef.current = true;
    committedOnPointerUpRef.current = false;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (globalUpCleanupRef.current) {
      globalUpCleanupRef.current();
      globalUpCleanupRef.current = null;
    }
    const onGlobalUp = () => {
      globalUpCleanupRef.current = null;
      if (!draggingRef.current) return;
      draggingRef.current = false;
      committedOnPointerUpRef.current = true;
      commitValue(latestValRef.current);
    };
    window.addEventListener("pointerup", onGlobalUp, { once: true });
    window.addEventListener("pointercancel", onGlobalUp, { once: true });
    globalUpCleanupRef.current = () => {
      window.removeEventListener("pointerup", onGlobalUp);
      window.removeEventListener("pointercancel", onGlobalUp);
    };
  };

  return (
    <div class="av-slider-card" data-testid={testId}>
      <div class="av-slider-top">
        <span>{label}</span>
        <span class="mono" style={{ color: "var(--cyan)", fontWeight: 700 }}>
          {formatValue(localVal)}
        </span>
      </div>
      <input
        type="range"
        class="av-slider-input"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={localVal}
        disabled={disabled}
        onPointerDown={handlePointerDown}
        onInput={(e) => {
          const next = clampVal(Number((e.currentTarget as HTMLInputElement).value));
          latestValRef.current = next;
          setLocalVal(next);
          if (!draggingRef.current) {
            scheduleDebounced(next);
          }
        }}
        onChange={() => {
          if (committedOnPointerUpRef.current) {
            committedOnPointerUpRef.current = false;
            return;
          }
          if (draggingRef.current) return;
          scheduleDebounced(latestValRef.current);
        }}
      />
      {presets && presets.length > 0 && (
        <div class="av-slider-presets">
          {presets.map((p) => {
            const target = clampVal(p / presetScale);
            const active = Math.abs(localVal - target) <= step * 2.5;
            return (
              <button
                key={p}
                type="button"
                class={`btn btn-xs ${active ? "btn-cyan" : "btn-secondary"}`}
                disabled={disabled}
                onClick={() => {
                  latestValRef.current = target;
                  setLocalVal(target);
                  commitValue(target);
                }}
              >
                {p}%
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
