import { useState } from "preact/hooks";
import type { DaemonState } from "../hooks/useDaemonSocket";
import { OPERATING_MODES, type OperatingModeId } from "../modes/registry";
import type { UsbInventoryEntry } from "../types";
import {
  formatFreqMhz,
  formatLifecycleLabel,
  lifecycleBadgeClass,
  resolveAudioBinding,
  suggestModelForUsb,
} from "../utils/radioHelpers";
import type { RadioProfileInitialValues } from "./RadioProfileForm";
import type { StationSystemTab } from "./StationSystemDrawer";

interface Props {
  daemon: DaemonState;
  onOpenRadioConfig: (radioId: string) => void;
  onOpenMode: (radioId: string, modeId: OperatingModeId) => void;
  onOpenAddModal: (initialValues?: RadioProfileInitialValues) => void;
  onOpenSystemDrawer: (tab: StationSystemTab) => void;
}

export function RadioSplash({
  daemon,
  onOpenRadioConfig,
  onOpenMode,
  onOpenAddModal,
  onOpenSystemDrawer,
}: Props) {
  const [dummyBusy, setDummyBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const readyCount = daemon.radios.filter(
    (r) =>
      r.lifecycle_state === "READY" || r.lifecycle_state === "ACTIVE_SESSION"
  ).length;
  const unassignedUsb = daemon.usbDevices.filter(
    (u) => u.is_connected && !u.assigned_radio_id
  );
  const stationConfigured = Boolean(
    daemon.station?.callsign?.trim() && daemon.station?.grid?.trim()
  );
  const preflightStatus = daemon.preflight?.overall_status;
  const preflightIssue =
    preflightStatus === "ok_with_warnings" || preflightStatus === "fatal";

  const handleAddDummy = async () => {
    setActionErr(null);
    setDummyBusy(true);
    try {
      const num = daemon.radios.filter((r) => r.profile.is_dummy).length + 1;
      const ack = await daemon.sendCommand("radio.create_profile", {
        name: `Dummy Rig #${num} (-m 1)`,
        hamlib_model: 1,
        is_dummy: true,
        ptt_method: "cat",
        auto_connect: true,
      });
      if (ack.status !== "ok") {
        setActionErr(
          `${ack.error_code ?? "ERR"}: ${ack.error_message ?? "Failed to create dummy rig"}`
        );
      }
    } finally {
      setDummyBusy(false);
    }
  };

  const openModalForUsb = (usb: UsbInventoryEntry) => {
    const suggested = suggestModelForUsb(usb);
    const label = usb.product || usb.manufacturer || "Transceiver";
    const usbDuplex = daemon.audioDevices.find(
      (a) => a.supports_input && a.supports_output && Boolean(a.usb_vid)
    );
    onOpenAddModal({
      name: `${label} (${usb.usb_serial ?? "CAT"})`,
      serial_device_key: usb.device_key,
      hamlib_model: suggested,
      serial_baud_rate: suggested === 3073 || suggested === 3085 ? 115200 : 9600,
      ptt_method: "cat",
      audio_device_uid: usbDuplex?.device_uid ?? "",
      audio_rx_channel: "mono",
      audio_tx_gain_db: -6,
      auto_connect: true,
    });
  };

  return (
    <div class="console-stack" data-testid="setup-splash">
      {/* Hero / Fleet Toolbar */}
      <section class="splash-hero" aria-label="Transceiver Fleet Header">
        <div class="splash-hero-title">
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
            <h2>Station Transceivers</h2>
            <div class="splash-stats">
              <span class="badge badge-info">
                {daemon.radios.length} configured
              </span>
              <span class={`badge ${readyCount > 0 ? "badge-ok" : "badge-muted"}`}>
                {readyCount} ready
              </span>
              {unassignedUsb.length > 0 && (
                <span class="badge badge-warn">
                  {unassignedUsb.length} unassigned USB
                </span>
              )}
            </div>
          </div>
          <p class="muted">
            Select a transceiver to configure CAT/hardware settings and launch an operating mode.
          </p>
        </div>

        <div class="panel-actions">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-testid="add-dummy-btn"
            disabled={dummyBusy}
            onClick={() => void handleAddDummy()}
          >
            {dummyBusy ? "Adding..." : "+ Dummy Rig (-m 1)"}
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            data-testid="add-radio-btn"
            onClick={() => onOpenAddModal(undefined)}
          >
            + Add Radio
          </button>
        </div>
      </section>

      {/* Conditional Non-Blocking Alerts */}
      {!stationConfigured && (
        <div class="alert-strip warn" data-testid="splash-station-alert">
          <span>
            <strong>Station Callsign &amp; Grid not configured</strong> — required before Live RF transmissions (Demo Mode works immediately).
          </span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-testid="splash-configure-station-btn"
            onClick={() => onOpenSystemDrawer("station")}
          >
            Configure Station →
          </button>
        </div>
      )}

      {preflightIssue && (
        <div
          class={`alert-strip ${preflightStatus === "fatal" ? "fail" : "warn"}`}
          data-testid="splash-preflight-alert"
        >
          <span>
            <strong>
              {preflightStatus === "fatal"
                ? "Preflight Check Failed"
                : "Preflight Warnings Detected"}
            </strong>{" "}
            — inspect dependencies, audio permissions, or decoder status.
          </span>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-testid="splash-open-diagnostics-btn"
            onClick={() => onOpenSystemDrawer("diagnostics")}
          >
            Inspect Diagnostics →
          </button>
        </div>
      )}

      {actionErr && (
        <div class="alert-strip fail">
          <span class="mono">{actionErr}</span>
          <button
            type="button"
            class="btn btn-ghost btn-xs"
            onClick={() => setActionErr(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Grid: Configured Radios */}
      {daemon.radios.length === 0 ? (
        <section class="empty-fleet-box" aria-label="No Transceivers Configured">
          <h3>No Transceivers Configured</h3>
          <p class="muted" style={{ maxWidth: "560px" }}>
            {unassignedUsb.length > 0
              ? "A USB serial CAT cable is plugged in below. Configure it in one click, add a transceiver manually, or spin up a Hamlib Dummy Rig to explore in Demo Mode."
              : "Plug in a USB CAT transceiver or add a Hamlib Dummy Rig (-m 1) to configure your radio and explore operating modes."}
          </p>
          <div class="panel-actions">
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => onOpenAddModal(undefined)}
            >
              + Add Radio
            </button>
            <button
              type="button"
              class="btn btn-secondary"
              onClick={() => void handleAddDummy()}
            >
              + Dummy Rig (-m 1)
            </button>
          </div>
        </section>
      ) : (
        <section class="radio-fleet-grid" aria-label="Configured Transceivers">
          {daemon.radios.map((radio) => {
            const rid = radio.profile.radio_id;
            const audio = resolveAudioBinding(radio, daemon.audioDevices);
            const activeMode =
              OPERATING_MODES.find((m) =>
                m.isSessionActiveOnRadio(radio, daemon)
              ) ?? null;
            const activeBadge = activeMode
              ? activeMode.getActiveSessionBadge(radio, daemon)
              : null;
            const canControlCat =
              radio.lifecycle_state === "READY" ||
              radio.lifecycle_state === "ACTIVE_SESSION";

            const serialMatch = radio.profile.serial_device_key
              ? daemon.usbDevices.find(
                  (u) => u.device_key === radio.profile.serial_device_key
                )
              : null;
            const catDotClass = radio.profile.is_dummy
              ? "info"
              : canControlCat
              ? "ok"
              : serialMatch?.is_connected
              ? "warn"
              : "fail";
            const catLabel = radio.bound_serial_path
              ? radio.bound_serial_path
              : radio.profile.serial_device_key
              ? `${radio.profile.serial_device_key}${serialMatch && !serialMatch.is_connected ? " (Unplugged)" : ""}`
              : "Loopback Dummy";
            const audioDotClass =
              audio.status === "connected"
                ? "ok"
                : audio.status === "unplugged"
                ? "warn"
                : "info";

            return (
              <article
                key={rid}
                class={`fleet-card ${activeMode ? "is-live-session" : ""}`}
                data-testid={`radio-card-${rid}`}
              >
                <div
                  class="fleet-card-body"
                  data-testid={`open-radio-config-${rid}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenRadioConfig(rid)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenRadioConfig(rid);
                    }
                  }}
                >
                  <div class="radio-card-head">
                    <div style={{ minWidth: 0 }}>
                      <div class="radio-title">{radio.profile.name}</div>
                      <div class="muted mono" style={{ fontSize: "0.75rem" }}>
                        Hamlib #{radio.profile.hamlib_model} ·{" "}
                        {radio.profile.ptt_method.toUpperCase()} ·{" "}
                        {radio.profile.is_dummy
                          ? "Dummy"
                          : `${radio.profile.serial_baud_rate} baud`}
                      </div>
                    </div>
                    <div class="hw-badges">
                      <span
                        class={`badge ${lifecycleBadgeClass(radio.lifecycle_state)}`}
                      >
                        {formatLifecycleLabel(radio.lifecycle_state)}
                      </span>
                      {canControlCat && (
                        <span
                          class={`badge ${radio.ptt ? "badge-fail" : "badge-ok"}`}
                        >
                          {radio.ptt ? "TX" : "RX"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div class="vfo-strip">
                    <span class="vfo-freq mono">
                      {formatFreqMhz(radio.freq_hz)}
                    </span>
                    {radio.band && (
                      <span class="badge badge-info">{radio.band}</span>
                    )}
                    {radio.mode && (
                      <span class="mono muted" style={{ fontSize: "0.78rem" }}>
                        {radio.mode}
                        {radio.passband_hz ? ` · ${radio.passband_hz} Hz` : ""}
                      </span>
                    )}
                  </div>

                  <div class="hw-link-grid">
                    <div class="hw-link-chip" title={`CAT: ${catLabel}`}>
                      <span class={`status-dot ${catDotClass}`} />
                      <span class="hw-link-text mono">CAT: {catLabel}</span>
                    </div>
                    <div class="hw-link-chip" title={`Audio: ${audio.label}`}>
                      <span class={`status-dot ${audioDotClass}`} />
                      <span class="hw-link-text mono">Audio: {audio.label}</span>
                    </div>
                  </div>

                  {radio.last_error && (
                    <div class="radio-error mono">{radio.last_error}</div>
                  )}
                  {radio.lifecycle_state === "POWERED_OFF" && (
                    <div class="radio-standby">
                      USB cable connected — transceiver powered off or CAT silent.
                    </div>
                  )}
                </div>

                <div class="fleet-card-footer">
                  <span
                    class="fleet-card-hint"
                    onClick={() => onOpenRadioConfig(rid)}
                  >
                    Configure &amp; Modes →
                  </span>
                  {activeMode && activeBadge && (
                    <button
                      type="button"
                      class="btn btn-primary btn-xs"
                      data-testid={`resume-mode-${activeMode.id}-${rid}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenMode(rid, activeMode.id);
                      }}
                    >
                      ● {activeBadge} · Resume {activeMode.shortLabel} →
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Secondary Section: Detected Unassigned USB CAT Hardware */}
      {unassignedUsb.length > 0 && (
        <section class="console-stack" aria-label="Detected Unassigned USB CAT Cables">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span class="panel-kicker" style={{ margin: 0 }}>
              Detected Unassigned USB CAT Interfaces ({unassignedUsb.length})
            </span>
          </div>
          <div class="unassigned-usb-grid">
            {unassignedUsb.map((usb) => (
              <div key={usb.device_key} class="usb-detect-card">
                <div class="usb-detect-meta">
                  <div class="hw-name">
                    {usb.product || usb.manufacturer || "USB Serial CAT Cable"}
                  </div>
                  <div class="muted mono hw-meta">{usb.os_path}</div>
                  <div class="muted mono hw-meta">
                    {usb.real_tty_path ?? "unmapped"} ·{" "}
                    {usb.usb_vid && usb.usb_pid
                      ? `${usb.usb_vid}:${usb.usb_pid}`
                      : "vid:pid n/a"}
                    {usb.usb_serial ? ` · sn:${usb.usb_serial}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-cyan btn-sm"
                  data-testid={`assign-usb-${usb.device_key}`}
                  onClick={() => openModalForUsb(usb)}
                >
                  Configure Radio →
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
