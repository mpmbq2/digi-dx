import { useEffect, useState } from "preact/hooks";
import type { DaemonState } from "../hooks/useDaemonSocket";
import type { UsbInventoryEntry } from "../types";
import { formatLifecycleLabel, lifecycleBadgeClass } from "../utils/radioHelpers";
import { SlideOverDrawer } from "./Overlay";
import { PreflightPanel } from "./PreflightPanel";
import { SystemHealthGrid } from "./SystemHealthGrid";

export type StationSystemTab = "station" | "diagnostics" | "hardware";

interface Props {
  isOpen: boolean;
  activeTab: StationSystemTab;
  onTabChange: (tab: StationSystemTab) => void;
  onClose: () => void;
  daemon: DaemonState;
  onAssignUsb: (usb: UsbInventoryEntry) => void;
}

export function StationSystemDrawer({
  isOpen,
  activeTab,
  onTabChange,
  onClose,
  daemon,
  onAssignUsb,
}: Props) {
  const [callsign, setCallsign] = useState(daemon.station?.callsign ?? "");
  const [grid, setGrid] = useState(daemon.station?.grid ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (daemon.station?.callsign) setCallsign(daemon.station.callsign);
    if (daemon.station?.grid) setGrid(daemon.station.grid);
  }, [daemon.station?.callsign, daemon.station?.grid]);

  const handleSaveStation = async (e: Event) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const ack = await daemon.sendCommand(
        "station.update_config",
        { callsign, grid },
        daemon.authToken
      );
      if (ack.status === "ok") {
        setFeedback({
          ok: true,
          text: `Saved (${ack.command_id.slice(0, 8)})`,
        });
      } else {
        setFeedback({
          ok: false,
          text: `${ack.error_code ?? "ERROR"}: ${ack.error_message ?? "Rejected"}`,
        });
      }
    } catch (err) {
      setFeedback({ ok: false, text: String(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      title="Station & System Console"
      subtitle={`Station ID: ${daemon.station?.station_id ?? "initializing..."}`}
      onClose={onClose}
      testId="station-system-drawer"
    >
      <div class="cfg-tabs" role="tablist" aria-label="Station and System Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "station"}
          data-testid="drawer-tab-station"
          class={`cfg-tab-btn ${activeTab === "station" ? "active" : ""}`}
          onClick={() => onTabChange("station")}
        >
          Station Identity
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "diagnostics"}
          data-testid="drawer-tab-diagnostics"
          class={`cfg-tab-btn ${activeTab === "diagnostics" ? "active" : ""}`}
          onClick={() => onTabChange("diagnostics")}
        >
          Diagnostics
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "hardware"}
          data-testid="drawer-tab-hardware"
          class={`cfg-tab-btn ${activeTab === "hardware" ? "active" : ""}`}
          onClick={() => onTabChange("hardware")}
        >
          Audio &amp; USB ({daemon.audioDevices.length}/{daemon.usbDevices.length})
        </button>
      </div>

      {activeTab === "station" && (
        <section class="panel" aria-label="Station Identity Configuration">
          <div class="panel-header">
            <div>
              <p class="panel-kicker">Operator Identity</p>
              <h2>Station Callsign &amp; Maidenhead Grid</h2>
            </div>
            <span
              class={`badge ${daemon.authRequired ? "badge-info" : "badge-warn"}`}
            >
              {daemon.authRequired ? "TOKEN PROTECTED" : "OPEN LAN MUTATIONS"}
            </span>
          </div>

          <form
            class="station-form"
            onSubmit={(e) => void handleSaveStation(e)}
          >
            <label>
              <span>Callsign</span>
              <input
                type="text"
                data-testid="station-callsign-input"
                placeholder="e.g. K1ABC"
                value={callsign}
                onInput={(e) =>
                  setCallsign(
                    (e.currentTarget as HTMLInputElement).value.toUpperCase()
                  )
                }
                required
              />
            </label>
            <label>
              <span>Maidenhead Grid</span>
              <input
                type="text"
                data-testid="station-grid-input"
                placeholder="e.g. FN42"
                value={grid}
                onInput={(e) =>
                  setGrid(
                    (e.currentTarget as HTMLInputElement).value.toUpperCase()
                  )
                }
                required
              />
            </label>
            {daemon.authRequired && (
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Bearer Token</span>
                <input
                  type="password"
                  placeholder="DIGI_DX_AUTH_TOKEN"
                  value={daemon.authToken}
                  onInput={(e) =>
                    daemon.setAuthToken(
                      (e.currentTarget as HTMLInputElement).value
                    )
                  }
                />
              </label>
            )}
            <div class="form-actions">
              <button
                class="btn btn-primary btn-sm"
                type="submit"
                disabled={saving}
                data-testid="station-save-btn"
              >
                {saving ? "Saving..." : "Save Station Identity"}
              </button>
              {feedback && (
                <span class={feedback.ok ? "text-ok mono" : "text-err mono"}>
                  {feedback.text}
                </span>
              )}
            </div>
          </form>
        </section>
      )}

      {activeTab === "diagnostics" && (
        <div class="console-stack">
          <SystemHealthGrid
            connectionState={daemon.connectionState}
            lastHeartbeatAt={daemon.lastHeartbeatAt}
            health={daemon.health}
            preflight={daemon.preflight}
            outboxStats={daemon.outboxStats}
            audioDevices={daemon.audioDevices}
            usbDevices={daemon.usbDevices}
            radios={daemon.radios}
          />
          <PreflightPanel
            report={daemon.preflight}
            onRefresh={() => daemon.refreshAll(true)}
          />
        </div>
      )}

      {activeTab === "hardware" && (
        <div class="console-stack">
          <section class="panel" aria-label="USB Serial Inventory">
            <div class="panel-header">
              <div>
                <p class="panel-kicker">Hot-Plug Watcher</p>
                <h2>USB Serial CAT Cables ({daemon.usbDevices.length})</h2>
              </div>
            </div>
            {daemon.usbDevices.length === 0 ? (
              <p class="muted">
                No USB serial CAT cables detected. Plug in a cable to assign it to a transceiver profile.
              </p>
            ) : (
              <ul class="hw-list">
                {daemon.usbDevices.map((usb) => {
                  const assignedRadio = usb.assigned_radio_id
                    ? daemon.radios.find(
                        (r) => r.profile.radio_id === usb.assigned_radio_id
                      )
                    : undefined;
                  const liveState = !usb.is_connected
                    ? "DISCONNECTED"
                    : assignedRadio
                    ? assignedRadio.lifecycle_state
                    : usb.device_state;
                  return (
                    <li key={usb.device_key} class="hw-item">
                      <div class="usb-meta-col">
                        <div class="hw-name mono">{usb.os_path}</div>
                        <div class="muted mono hw-meta">
                          {usb.real_tty_path ?? "unmapped"} ·{" "}
                          {usb.usb_vid && usb.usb_pid
                            ? `${usb.usb_vid}:${usb.usb_pid}`
                            : "vid:pid n/a"}
                          {usb.usb_serial ? ` · sn:${usb.usb_serial}` : ""}
                          {usb.product ? ` · ${usb.product}` : ""}
                          {assignedRadio ? ` · → ${assignedRadio.profile.name}` : ""}
                        </div>
                      </div>
                      <div class="hw-badges">
                        <span
                          class={`badge ${
                            usb.is_connected ? "badge-info" : "badge-muted"
                          }`}
                        >
                          {usb.is_connected ? "PLUGGED" : "UNPLUGGED"}
                        </span>
                        <span class={`badge ${lifecycleBadgeClass(liveState)}`}>
                          {formatLifecycleLabel(liveState)}
                        </span>
                        {usb.is_connected && !usb.assigned_radio_id && (
                          <button
                            type="button"
                            class="btn btn-primary btn-xs"
                            onClick={() => onAssignUsb(usb)}
                          >
                            Assign
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section class="panel" aria-label="Audio Interfaces Inventory">
            <div class="panel-header">
              <div>
                <p class="panel-kicker">cpal Enumeration</p>
                <h2>Audio Interfaces ({daemon.audioDevices.length})</h2>
              </div>
            </div>
            {daemon.audioDevices.length === 0 ? (
              <p class="muted">No audio interfaces enumerated.</p>
            ) : (
              <ul class="hw-list">
                {daemon.audioDevices.map((dev) => (
                  <li key={`${dev.device_uid}-${dev.index}`} class="hw-item">
                    <div class="usb-meta-col">
                      <div class="hw-name">{dev.name}</div>
                      <div class="muted mono hw-meta">
                        {dev.host_name} · in:{dev.max_input_channels}ch · out:
                        {dev.max_output_channels}ch ·{" "}
                        {dev.default_sample_rate
                          ? `${dev.default_sample_rate} Hz`
                          : "rate n/a"}
                        {` · ${dev.device_uid}`}
                      </div>
                    </div>
                    <div class="hw-badges">
                      {dev.supports_input && dev.supports_output && (
                        <span class="badge badge-ok">DUPLEX</span>
                      )}
                      {dev.supports_48khz && (
                        <span class="badge badge-info">48 kHz</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </SlideOverDrawer>
  );
}
