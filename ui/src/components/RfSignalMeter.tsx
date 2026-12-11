import type { RadioSummary } from "../types";

interface Props {
  radio: RadioSummary;
  isTransmitting?: boolean;
  testId?: string;
}

export function strengthToSUnits(db: number | null | undefined): {
  shortLabel: string;
  fullLabel: string;
  pct: number;
} {
  if (db === null || db === undefined) {
    return { shortLabel: "—", fullLabel: "—", pct: 0 };
  }
  if (db <= 0) {
    const s = Math.max(0, Math.min(9, Math.round(9 + db / 6)));
    return {
      shortLabel: `S${s}`,
      fullLabel: `S${s} (${db} dB)`,
      pct: Math.max(4, Math.min(65, ((db + 54) / 54) * 65)),
    };
  }
  const over = Math.min(60, db);
  return {
    shortLabel: `S9+${over}`,
    fullLabel: `S9+${over} (+${db} dB)`,
    pct: 65 + (over / 60) * 35,
  };
}

function swrToMeterPct(swr: number | null): number {
  if (swr === null) return 0;
  return Math.max(8, Math.min(100, 8 + ((swr - 1.0) / 2.0) * 92));
}

export function RfSignalMeter({
  radio,
  isTransmitting = radio.ptt,
  testId = "rf-signal-meter",
}: Props) {
  const caps = radio.capabilities;
  const supportsStrength = Boolean(
    caps && (caps.get_levels ?? []).includes("STRENGTH")
  );
  const supportsSwr = Boolean(caps && (caps.get_levels ?? []).includes("SWR"));

  if (!supportsStrength && !supportsSwr && radio.settings?.strength_db == null) {
    return null;
  }

  const sMeter = strengthToSUnits(radio.settings?.strength_db);
  const rawTxSwr = radio.settings?.tx_swr;
  const txSwr: number | null =
    typeof rawTxSwr === "number" && Number.isFinite(rawTxSwr) && rawTxSwr >= 1
      ? rawTxSwr
      : null;
  const txSwrLive = Boolean(radio.settings?.tx_swr_live);
  const swrToneClass =
    txSwr === null
      ? "unknown"
      : txSwr <= 1.5
      ? "good"
      : txSwr <= 2.5
      ? "warn"
      : "high";
  const showSwrMeter = isTransmitting && supportsSwr;

  return (
    <div
      data-testid={testId}
      class={`rf-meter ${showSwrMeter ? `tx ${swrToneClass}` : "rx"}`}
      title={
        showSwrMeter
          ? txSwr !== null
            ? `TX SWR: ${txSwr.toFixed(1)}:1${txSwrLive ? " (live)" : ""}`
            : "TX SWR (measuring 1s after TX start)"
          : `RX S-Meter: ${sMeter.fullLabel}${
              txSwr !== null ? ` · Last TX SWR: ${txSwr.toFixed(1)}:1` : ""
            }`
      }
    >
      <span class="rf-meter-tag">{showSwrMeter ? "SWR" : "S"}</span>
      <div class="rf-meter-track">
        <div
          class={`rf-meter-fill ${
            showSwrMeter ? `swr ${swrToneClass}` : "smeter"
          }`}
          style={{
            width: `${showSwrMeter ? swrToMeterPct(txSwr) : sMeter.pct}%`,
          }}
        />
      </div>
      <span class="rf-meter-val">
        {showSwrMeter
          ? txSwr !== null
            ? `${txSwr.toFixed(1)}:1`
            : "…"
          : sMeter.shortLabel}
      </span>
    </div>
  );
}
