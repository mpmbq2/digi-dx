import type { JSX } from "preact";
import { ModernFt8Console } from "../components/modern-ft8/ModernFt8Console";
import type { DaemonState } from "../hooks/useDaemonSocket";
import type { RadioSummary } from "../types";
import { resolveAudioBinding } from "../utils/radioHelpers";

export type OperatingModeId = "ft8";

export interface ModeReadinessPill {
  label: string;
  tone: "ok" | "warn" | "info" | "muted";
}

export interface ModeRenderProps {
  daemon: DaemonState;
  radio: RadioSummary;
  onBackToSplash: () => void;
}

export interface ModeDefinition {
  id: OperatingModeId;
  name: string;
  shortLabel: string;
  description: string;
  fullViewport: boolean;
  isSessionActiveOnRadio: (radio: RadioSummary, daemon: DaemonState) => boolean;
  getActiveSessionBadge: (
    radio: RadioSummary,
    daemon: DaemonState
  ) => string | null;
  getReadinessPills: (
    radio: RadioSummary,
    daemon: DaemonState
  ) => ModeReadinessPill[];
  render: (props: ModeRenderProps) => JSX.Element;
}

const FT8_MODE: ModeDefinition = {
  id: "ft8",
  name: "FT8 / FT4",
  shortLabel: "FT8 / FT4",
  description:
    "Weak-signal digital QSO console with live waterfall, QSO swimlanes, auto-sequencer & channel roster.",
  fullViewport: true,
  isSessionActiveOnRadio: (radio, daemon) =>
    Boolean(
      daemon.session?.active &&
        daemon.session.radio_id === radio.profile.radio_id
    ),
  getActiveSessionBadge: (radio, daemon) => {
    if (
      !daemon.session?.active ||
      daemon.session.radio_id !== radio.profile.radio_id
    ) {
      return null;
    }
    if (daemon.session.is_demo) {
      const scale = daemon.session.slot_clock?.scale ?? daemon.slotClock?.scale ?? 1;
      return `DEMO ${scale}x`;
    }
    const digitalMode =
      daemon.session.digital_mode === "FT4" ||
      daemon.session.slot_clock?.slot_ms === 7500
        ? "FT4"
        : "FT8";
    return `${digitalMode} LIVE`;
  },
  getReadinessPills: (radio, daemon) => {
    const pills: ModeReadinessPill[] = [];
    const catReady =
      radio.lifecycle_state === "READY" ||
      radio.lifecycle_state === "ACTIVE_SESSION";
    pills.push(
      catReady
        ? { label: "CAT Ready", tone: "ok" }
        : { label: "CAT Offline · Demo OK", tone: "warn" }
    );

    const audio = resolveAudioBinding(radio, daemon.audioDevices);
    if (audio.status === "connected") {
      pills.push({ label: "USB Audio Ready", tone: "ok" });
    } else if (audio.status === "unplugged") {
      pills.push({ label: "Audio Unplugged", tone: "warn" });
    } else {
      pills.push({ label: "Demo Audio Only", tone: "muted" });
    }

    const call = daemon.station?.callsign?.trim();
    const grid = daemon.station?.grid?.trim();
    if (call && grid) {
      pills.push({
        label: `${call.toUpperCase()} · ${grid.slice(0, 4).toUpperCase()}`,
        tone: "info",
      });
    } else {
      pills.push({ label: "Callsign needed for Live", tone: "warn" });
    }

    if (
      daemon.session?.active &&
      daemon.session.radio_id &&
      daemon.session.radio_id !== radio.profile.radio_id
    ) {
      pills.push({
        label: "Session active on another rig",
        tone: "warn",
      });
    }

    return pills;
  },
  render: ({ daemon, radio, onBackToSplash }) => (
    <ModernFt8Console
      daemon={daemon}
      radio={radio}
      onNavigateSetup={onBackToSplash}
    />
  ),
};

export const OPERATING_MODES: readonly ModeDefinition[] = [FT8_MODE];

export function getOperatingMode(id: string): ModeDefinition | null {
  return OPERATING_MODES.find((mode) => mode.id === id) ?? null;
}
