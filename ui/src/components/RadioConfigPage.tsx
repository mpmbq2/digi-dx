import { useEffect, useMemo, useState } from "preact/hooks";
import type { DaemonState } from "../hooks/useDaemonSocket";
import { OPERATING_MODES, type OperatingModeId } from "../modes/registry";
import type { RadioSummary } from "../types";
import {
  BAND_PRESETS,
  formatFreqMhz,
  formatLifecycleLabel,
  lifecycleBadgeClass,
} from "../utils/radioHelpers";
import { DebouncedLevelSlider } from "./DebouncedLevelSlider";
import { RadioProfileForm } from "./RadioProfileForm";
import { RfSignalMeter } from "./RfSignalMeter";

interface Props {
  daemon: DaemonState;
  radio: RadioSummary;
  onOpenMode: (modeId: OperatingModeId) => void;
  onDeleted: () => void;
}

type ConfigTab = "controls" | "hardware";

const LEVEL_META: Record<
  string,
  {
    label: string;
    min: number;
    max: number;
    step: number;
    unit: string;
    scalePct: boolean;
    presets?: readonly number[];
  }
> = {
  RFPOWER: {
    label: "RF Power",
    min: 0.05,
    max: 1,
    step: 0.01,
    unit: "%",
    scalePct: true,
    presets: [10, 25, 50, 100],
  },
  AF: { label: "AF Gain", min: 0, max: 1, step: 0.01, unit: "%", scalePct: true },
  RF: { label: "RF Gain", min: 0, max: 1, step: 0.01, unit: "%", scalePct: true },
  SQL: { label: "Squelch", min: 0, max: 1, step: 0.01, unit: "%", scalePct: true },
  MICGAIN: {
    label: "Mic Gain",
    min: 0,
    max: 1,
    step: 0.01,
    unit: "%",
    scalePct: true,
  },
  NR: { label: "NR Level", min: 0, max: 1, step: 0.01, unit: "%", scalePct: true },
  NB: { label: "NB Level", min: 0, max: 1, step: 0.01, unit: "%", scalePct: true },
  COMP: {
    label: "Compression",
    min: 0,
    max: 1,
    step: 0.01,
    unit: "%",
    scalePct: true,
  },
  KEYSPD: {
    label: "CW Key Speed",
    min: 4,
    max: 60,
    step: 1,
    unit: " WPM",
    scalePct: false,
  },
};

const FUNC_LABELS: Record<string, string> = {
  TUNER: "ATU",
  NB: "Noise Blanker",
  NR: "Noise Reduction",
  COMP: "Speech Comp",
  VOX: "VOX",
  LOCK: "Dial Lock",
  ANF: "Auto Notch",
  MON: "TX Monitor",
  RIT: "RIT",
  XIT: "XIT",
};

export function RadioConfigPage({
  daemon,
  radio,
  onOpenMode,
  onDeleted,
}: Props) {
  const rid = radio.profile.radio_id;
  const caps = radio.capabilities;
  const settings = radio.settings;
  const isReady = radio.lifecycle_state === "READY";
  const canControlCat =
    isReady || radio.lifecycle_state === "ACTIVE_SESSION";

  const [userSelectedTab, setUserSelectedTab] = useState<ConfigTab | null>(null);
  const activeTab: ConfigTab =
    userSelectedTab ?? (canControlCat ? "controls" : "hardware");

  const [freqInput, setFreqInput] = useState(
    radio.freq_hz ? String(radio.freq_hz) : "14074000"
  );
  const [modeInput, setModeInput] = useState(radio.mode ?? "USB");
  const [pbInput, setPbInput] = useState(
    radio.passband_hz !== null ? String(radio.passband_hz) : "2400"
  );
  const [ritInput, setRitInput] = useState(String(settings?.rit_hz ?? 0));
  const [xitInput, setXitInput] = useState(String(settings?.xit_hz ?? 0));
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [profileFeedback, setProfileFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setUserSelectedTab(null);
    setConfirmDelete(false);
    setStatusMsg(null);
    setProfileFeedback(null);
  }, [rid]);

  useEffect(() => {
    if (radio.freq_hz) setFreqInput(String(radio.freq_hz));
  }, [radio.freq_hz]);

  useEffect(() => {
    if (radio.mode) setModeInput(radio.mode);
    if (radio.passband_hz !== null) setPbInput(String(radio.passband_hz));
  }, [radio.mode, radio.passband_hz]);

  useEffect(() => {
    if (settings?.rit_hz !== null && settings?.rit_hz !== undefined) {
      setRitInput(String(settings.rit_hz));
    }
    if (settings?.xit_hz !== null && settings?.xit_hz !== undefined) {
      setXitInput(String(settings.xit_hz));
    }
  }, [settings?.rit_hz, settings?.xit_hz]);

  const holdsLease =
    radio.lease_holder === daemon.actor ||
    (Boolean(daemon.heldLeases[rid]) && radio.lease_holder === null);

  const ensureLeaseAndRun = async (
    kind: string,
    payload: Record<string, unknown>,
    okText?: string
  ) => {
    if (!holdsLease) {
      const claimAck = await daemon.claimLease(rid, false);
      if (claimAck.status !== "ok") {
        setStatusMsg({
          ok: false,
          text: `${claimAck.error_code ?? "ERR"}: ${
            claimAck.error_message ?? "Lease failed"
          }`,
        });
        return;
      }
    }
    let ack = await daemon.sendCommand(kind, payload, undefined, rid);
    if (ack.error_code === "LEASE_REQUIRED") {
      const reclaim = await daemon.claimLease(rid, false);
      if (reclaim.status === "ok") {
        ack = await daemon.sendCommand(kind, payload, undefined, rid);
      }
    }
    setStatusMsg({
      ok: ack.status === "ok",
      text:
        ack.status === "ok"
          ? okText ?? `${kind} ok`
          : `${ack.error_code ?? "ERR"}: ${ack.error_message ?? `${kind} failed`}`,
    });
  };

  const runDirectCmd = async (
    kind: string,
    payload: Record<string, unknown>,
    okText?: string
  ) => {
    const ack = await daemon.sendCommand(kind, payload, undefined, rid);
    setStatusMsg({
      ok: ack.status === "ok",
      text:
        ack.status === "ok"
          ? okText ?? `${kind} ok`
          : `${ack.error_code ?? "ERR"}: ${ack.error_message ?? `${kind} failed`}`,
    });
    return ack;
  };

  const handleSaveProfile = async (payload: Record<string, unknown>) => {
    setProfileSaving(true);
    setProfileFeedback(null);
    try {
      const ack = await daemon.sendCommand(
        "radio.update_profile",
        payload,
        undefined,
        rid
      );
      if (ack.status === "ok") {
        setProfileFeedback({ ok: true, text: "Radio profile updated" });
      } else {
        setProfileFeedback({
          ok: false,
          text: `${ack.error_code ?? "ERR"}: ${
            ack.error_message ?? "Update failed"
          }`,
        });
      }
    } catch (err) {
      setProfileFeedback({ ok: false, text: String(err) });
    } finally {
      setProfileSaving(false);
    }
  };

  const modeChoices = useMemo(() => {
    if (caps?.modes && caps.modes.length > 0) return caps.modes;
    return ["USB", "PKTUSB", "LSB", "CW", "FM", "AM"];
  }, [caps?.modes]);

  const sliderLevels = useMemo(() => {
    const setList = caps?.set_levels ?? [];
    return setList.filter((name) => Boolean(LEVEL_META[name]));
  }, [caps?.set_levels]);

  const funcChoices = useMemo(() => {
    return caps?.set_funcs ?? [];
  }, [caps?.set_funcs]);

  const supportsAtuTune = Boolean(caps && (caps.vfo_ops ?? []).includes("TUNE"));
  const supportsAtuToggle = funcChoices.includes("TUNER");
  const supportsAtuRead = Boolean(
    caps &&
      ((caps.get_funcs ?? []).includes("TUNER") || supportsAtuToggle)
  );
  const otherFuncs = useMemo(
    () => funcChoices.filter((fn) => fn !== "TUNER"),
    [funcChoices]
  );

  const rawTunerFunc = settings?.funcs?.TUNER;
  const tunerActive =
    typeof rawTunerFunc === "boolean" ? rawTunerFunc : false;

  return (
    <div class="console-stack" data-testid="radio-config-page">
      {/* 1. Compact Radio Telemetry Header */}
      <section class="panel" aria-label="Radio Live Telemetry and Supervision">
        <div class="panel-header">
          <div>
            <p class="panel-kicker">Transceiver Configuration &amp; Control</p>
            <h2>{radio.profile.name}</h2>
            <p class="muted mono" style={{ fontSize: "0.78rem" }}>
              Hamlib #{radio.profile.hamlib_model} · 127.0.0.1:
              {radio.profile.rigctld_port}
              {radio.rigctld_pid ? ` (pid ${radio.rigctld_pid})` : ""}
              {radio.bound_serial_path ? ` · ${radio.bound_serial_path}` : ""}
            </p>
          </div>
          <div class="panel-actions">
            <span class={`badge ${lifecycleBadgeClass(radio.lifecycle_state)}`}>
              {formatLifecycleLabel(radio.lifecycle_state)}
            </span>
            {canControlCat && (
              <span class={`badge ${radio.ptt ? "badge-fail" : "badge-ok"}`}>
                {radio.ptt ? "TX" : "RX"}
              </span>
            )}
            {holdsLease ? (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                onClick={() => void daemon.releaseLease(rid)}
              >
                Release Lease
              </button>
            ) : (
              <button
                type="button"
                class="btn btn-cyan btn-sm"
                onClick={() => void daemon.claimLease(rid, false)}
              >
                Claim Control
              </button>
            )}
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              disabled={!canControlCat}
              onClick={() =>
                void runDirectCmd(
                  "radio.refresh_settings",
                  {},
                  "CAT settings refreshed"
                )
              }
            >
              Refresh CAT
            </button>
            <button
              type="button"
              class="btn btn-danger btn-sm"
              data-testid="radio-halt-tx"
              onClick={() =>
                void runDirectCmd("tx.halt_emergency", {}, "Emergency halt sent")
              }
            >
              HALT TX
            </button>
          </div>
        </div>

        <div class="vfo-strip">
          <span class="vfo-freq mono">{formatFreqMhz(radio.freq_hz)}</span>
          {radio.band && <span class="badge badge-info">{radio.band}</span>}
          {settings?.vfo && <span class="badge badge-muted">{settings.vfo}</span>}
          {settings?.split && (
            <span class="badge badge-warn">
              SPLIT {settings.tx_vfo ? `→ ${settings.tx_vfo}` : ""}
            </span>
          )}
          {radio.mode && (
            <span class="mono muted" style={{ fontSize: "0.8rem" }}>
              {radio.mode}
              {radio.passband_hz ? ` · ${radio.passband_hz} Hz` : ""}
            </span>
          )}
          {settings?.rf_power_watts !== null &&
            settings?.rf_power_watts !== undefined && (
              <span class="badge badge-info">
                {settings.rf_power_watts.toFixed(1)} W
              </span>
            )}
          <RfSignalMeter radio={radio} />
          <span class="lease-tag mono muted">
            {radio.lease_holder
              ? holdsLease
                ? "Lease: YOU"
                : `Lease: ${radio.lease_holder}`
              : "Lease: unclaimed"}
          </span>
        </div>

        {radio.last_error && (
          <div
            class="alert-strip fail"
            style={{ marginTop: "0.6rem" }}
          >
            <span class="mono">{radio.last_error}</span>
            <button
              type="button"
              class="btn btn-secondary btn-xs"
              onClick={() =>
                void runDirectCmd("radio.restart", {}, "Worker restarted")
              }
            >
              Restart Worker
            </button>
          </div>
        )}

        {radio.lifecycle_state === "POWERED_OFF" && (
          <div
            class="radio-standby"
            style={{ marginTop: "0.6rem" }}
          >
            <span>
              USB cable is plugged in, but transceiver is not responding to CAT (powered off, or verify baud rate &amp; CI-V).
            </span>
            <button
              type="button"
              class="btn btn-secondary btn-xs"
              onClick={() =>
                void runDirectCmd("radio.restart", {}, "CAT probe triggered")
              }
            >
              Probe Now
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            class={`alert-strip ${statusMsg.ok ? "ok" : "fail"}`}
            style={{ marginTop: "0.6rem" }}
            data-testid="radio-status-msg"
          >
            <span class="mono">{statusMsg.text}</span>
            <button
              type="button"
              class="btn btn-ghost btn-xs"
              onClick={() => setStatusMsg(null)}
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* 2. Operating Modes Launcher (Extensible Mode Registry) */}
      <section
        class="mode-launcher-panel"
        aria-label="Operating Modes"
        data-testid="mode-launcher"
      >
        <div class="mode-launcher-head">
          <h2>Operating Modes ({OPERATING_MODES.length})</h2>
          <span class="muted mono" style={{ fontSize: "0.74rem" }}>
            Select a mode console to operate on {radio.profile.name}
          </span>
        </div>
        <div class="mode-launcher-grid">
          {OPERATING_MODES.map((mode) => {
            const activeHere = mode.isSessionActiveOnRadio(radio, daemon);
            const activeBadge = mode.getActiveSessionBadge(radio, daemon);
            const readinessPills = mode.getReadinessPills(radio, daemon);

            return (
              <article
                key={mode.id}
                class={`mode-card ${activeHere ? "is-active" : ""}`}
                data-testid={`mode-card-${mode.id}`}
              >
                <div class="mode-card-top">
                  <div>
                    <h3 class="mode-card-title">{mode.name}</h3>
                    <p class="mode-card-desc">{mode.description}</p>
                  </div>
                  {activeBadge && (
                    <span class="badge badge-ok">● {activeBadge}</span>
                  )}
                </div>

                <div class="mode-pills-row">
                  {readinessPills.map((pill) => (
                    <span
                      key={pill.label}
                      class={`badge ${
                        pill.tone === "ok"
                          ? "badge-ok"
                          : pill.tone === "warn"
                          ? "badge-warn"
                          : pill.tone === "info"
                          ? "badge-info"
                          : "badge-muted"
                      }`}
                    >
                      {pill.label}
                    </span>
                  ))}
                </div>

                <div class="mode-card-actions">
                  <span class="muted mono" style={{ fontSize: "0.74rem" }}>
                    {activeHere
                      ? "Session currently running"
                      : canControlCat
                      ? "Ready for Live & Demo"
                      : "Demo Mode available offline"}
                  </span>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    data-testid={`launch-mode-${mode.id}`}
                    onClick={() => onOpenMode(mode.id)}
                  >
                    {activeHere
                      ? `Resume ${mode.shortLabel} Session →`
                      : `Open ${mode.shortLabel} Console →`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. Tabbed Configuration Workspace: Rig Controls | Hardware & Profile */}
      <div class="cfg-tabs-bar" data-testid="radio-config-tabs">
        <div class="cfg-tabs" role="tablist" aria-label="Radio Config Sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "controls"}
            data-testid="radio-tab-controls"
            class={`cfg-tab-btn ${activeTab === "controls" ? "active" : ""}`}
            onClick={() => setUserSelectedTab("controls")}
          >
            Rig Controls
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "hardware"}
            data-testid="radio-tab-hardware"
            class={`cfg-tab-btn ${activeTab === "hardware" ? "active" : ""}`}
            onClick={() => setUserSelectedTab("hardware")}
          >
            Hardware &amp; Profile
          </button>
        </div>

        <span class="muted mono" style={{ fontSize: "0.76rem" }}>
          {activeTab === "controls"
            ? "Live CAT frequency, mode, RF/DSP levels & ATU"
            : "Serial port, Hamlib model, USB audio & worker supervision"}
        </span>
      </div>

      {activeTab === "controls" && (
        <div class="console-stack" data-testid="radio-controls-pane">
          {!canControlCat && (
            <div class="demo-inline-note">
              <span>
                Radio CAT is currently offline ({formatLifecycleLabel(radio.lifecycle_state)}). Below are the controls supported by Hamlib model #{radio.profile.hamlib_model} once connected.
              </span>
              <button
                type="button"
                class="btn btn-secondary btn-xs"
                onClick={() => setUserSelectedTab("hardware")}
              >
                Open Hardware &amp; Profile →
              </button>
            </div>
          )}

          <div class="main-grid">
            {/* VFO, Band, Mode, Split, RIT/XIT */}
            <section class="panel" aria-label="Frequency, Mode and VFO Controls">
              <div class="panel-header">
                <div>
                  <p class="panel-kicker">CAT Tuning</p>
                  <h2>VFO, Band &amp; Mode</h2>
                  <p class="muted">
                    Quick band jumps and full transceiver VFO / mode controls
                  </p>
                </div>
              </div>

              <div class="console-stack" style={{ gap: "0.75rem" }}>
                <div class="preset-row">
                  {BAND_PRESETS.map((p) => (
                    <button
                      key={p.band}
                      type="button"
                      class={`btn btn-xs ${
                        radio.band === p.band ? "btn-cyan" : "btn-secondary"
                      }`}
                      disabled={!isReady || radio.ptt}
                      onClick={() =>
                        void ensureLeaseAndRun(
                          "radio.set_freq",
                          { freq_hz: p.hz },
                          `Tuned to ${p.band} (${p.mhz} MHz)`
                        )
                      }
                    >
                      {p.band} {p.mhz}
                    </button>
                  ))}
                </div>

                <div class="cat-controls">
                  <form
                    class="cat-group"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!isReady || radio.ptt) return;
                      void ensureLeaseAndRun("radio.set_freq", {
                        freq_hz: Number(freqInput),
                      });
                    }}
                  >
                    <label class="muted" style={{ fontSize: "0.78rem" }}>
                      Dial Hz:
                    </label>
                    <input
                      type="number"
                      class="mono input-sm"
                      value={freqInput}
                      onInput={(e) =>
                        setFreqInput((e.currentTarget as HTMLInputElement).value)
                      }
                    />
                    <button
                      type="submit"
                      class="btn btn-secondary btn-sm"
                      disabled={!isReady || radio.ptt}
                    >
                      Set Hz
                    </button>
                  </form>

                  <div class="cat-group">
                    <label class="muted" style={{ fontSize: "0.78rem" }}>
                      Mode:
                    </label>
                    <select
                      class="av-select input-sm"
                      aria-label="Rig Mode"
                      value={modeInput}
                      onChange={(e) =>
                        setModeInput(
                          (e.currentTarget as HTMLSelectElement).value
                        )
                      }
                    >
                      {modeChoices.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      class="mono input-xs"
                      aria-label="Passband Hz"
                      value={pbInput}
                      onInput={(e) =>
                        setPbInput((e.currentTarget as HTMLInputElement).value)
                      }
                    />
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      disabled={!isReady || radio.ptt}
                      onClick={() =>
                        void ensureLeaseAndRun("radio.set_mode", {
                          mode: modeInput,
                          passband_hz: Number(pbInput),
                        })
                      }
                    >
                      Set Mode
                    </button>
                  </div>
                </div>

                {caps && caps.vfos.length > 0 && (
                  <div class="cat-controls">
                    <span class="muted" style={{ fontSize: "0.78rem" }}>
                      Active VFO:
                    </span>
                    <div class="seg-group">
                      {caps.vfos.map((vfo) => (
                        <button
                          key={vfo}
                          type="button"
                          class={`btn btn-xs ${
                            settings?.vfo === vfo ? "btn-cyan" : "btn-secondary"
                          }`}
                          disabled={!isReady || radio.ptt}
                          onClick={() =>
                            void ensureLeaseAndRun("radio.set_vfo", { vfo })
                          }
                        >
                          {vfo}
                        </button>
                      ))}
                    </div>

                    {caps.has_split && (
                      <button
                        type="button"
                        class={`btn btn-xs ${
                          settings?.split ? "btn-primary" : "btn-secondary"
                        }`}
                        disabled={!isReady || radio.ptt}
                        onClick={() =>
                          void ensureLeaseAndRun("radio.set_split", {
                            enabled: !(settings?.split ?? false),
                            tx_vfo: settings?.vfo === "VFOB" ? "VFOA" : "VFOB",
                          })
                        }
                      >
                        Split: {settings?.split ? "ON" : "OFF"}
                      </button>
                    )}
                  </div>
                )}

                {(caps?.max_rit_hz || caps?.max_xit_hz) && (
                  <div class="cat-controls">
                    {caps.max_rit_hz && (
                      <div class="cat-group">
                        <label class="muted" style={{ fontSize: "0.78rem" }}>
                          RIT (Hz):
                        </label>
                        <input
                          type="number"
                          class="mono input-xs"
                          min={-caps.max_rit_hz}
                          max={caps.max_rit_hz}
                          value={ritInput}
                          onInput={(e) =>
                            setRitInput(
                              (e.currentTarget as HTMLInputElement).value
                            )
                          }
                        />
                        <button
                          type="button"
                          class="btn btn-secondary btn-xs"
                          disabled={!isReady}
                          onClick={() =>
                            void ensureLeaseAndRun("radio.set_rit", {
                              offset_hz: Number(ritInput),
                            })
                          }
                        >
                          Set
                        </button>
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs"
                          disabled={!isReady}
                          title="Zero RIT offset"
                          onClick={() => {
                            setRitInput("0");
                            void ensureLeaseAndRun("radio.set_rit", {
                              offset_hz: 0,
                            });
                          }}
                        >
                          0
                        </button>
                      </div>
                    )}
                    {caps.max_xit_hz && (
                      <div class="cat-group">
                        <label class="muted" style={{ fontSize: "0.78rem" }}>
                          XIT (Hz):
                        </label>
                        <input
                          type="number"
                          class="mono input-xs"
                          min={-caps.max_xit_hz}
                          max={caps.max_xit_hz}
                          value={xitInput}
                          onInput={(e) =>
                            setXitInput(
                              (e.currentTarget as HTMLInputElement).value
                            )
                          }
                        />
                        <button
                          type="button"
                          class="btn btn-secondary btn-xs"
                          disabled={!isReady}
                          onClick={() =>
                            void ensureLeaseAndRun("radio.set_xit", {
                              offset_hz: Number(xitInput),
                            })
                          }
                        >
                          Set
                        </button>
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs"
                          disabled={!isReady}
                          title="Zero XIT offset"
                          onClick={() => {
                            setXitInput("0");
                            void ensureLeaseAndRun("radio.set_xit", {
                              offset_hz: 0,
                            });
                          }}
                        >
                          0
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Dynamic RF, Receiver & DSP Settings */}
            <section
              class="panel"
              aria-label="Transceiver RF and DSP Settings"
            >
              <div class="panel-header">
                <div>
                  <p class="panel-kicker">
                    Hamlib Model #{radio.profile.hamlib_model}
                  </p>
                  <h2>RF, Receiver &amp; DSP Settings</h2>
                  <p class="muted">
                    Capability-driven levels, front-end stages, and internal ATU
                  </p>
                </div>
              </div>

              <div class="console-stack" style={{ gap: "0.85rem" }}>
                {caps &&
                  (caps.preamp_db.length > 0 ||
                    caps.att_db.length > 0 ||
                    caps.agc_levels.length > 0) && (
                    <div class="discrete-settings">
                      {caps.preamp_db.length > 0 && (
                        <div class="setting-row">
                          <span class="muted">Preamp</span>
                          <div class="seg-group">
                            {caps.preamp_db.map((db) => {
                              const cur = Math.round(
                                settings?.levels?.PREAMP ?? 0
                              );
                              return (
                                <button
                                  key={db}
                                  type="button"
                                  class={`btn btn-xs ${
                                    cur === db ? "btn-cyan" : "btn-secondary"
                                  }`}
                                  disabled={!canControlCat || radio.ptt}
                                  onClick={() =>
                                    void ensureLeaseAndRun("radio.set_level", {
                                      name: "PREAMP",
                                      value: db,
                                    })
                                  }
                                >
                                  {db === 0 ? "Off" : `${db} dB`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {caps.att_db.length > 0 && (
                        <div class="setting-row">
                          <span class="muted">Attenuator</span>
                          <div class="seg-group">
                            {caps.att_db.map((db) => {
                              const cur = Math.round(
                                settings?.levels?.ATT ?? 0
                              );
                              return (
                                <button
                                  key={db}
                                  type="button"
                                  class={`btn btn-xs ${
                                    cur === db ? "btn-cyan" : "btn-secondary"
                                  }`}
                                  disabled={!canControlCat || radio.ptt}
                                  onClick={() =>
                                    void ensureLeaseAndRun("radio.set_level", {
                                      name: "ATT",
                                      value: db,
                                    })
                                  }
                                >
                                  {db === 0 ? "Off" : `${db} dB`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {caps.agc_levels.length > 0 && (
                        <div class="setting-row">
                          <span class="muted">AGC</span>
                          <div class="seg-group">
                            {caps.agc_levels.map((opt) => {
                              const cur = Math.round(
                                settings?.levels?.AGC ?? -1
                              );
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  class={`btn btn-xs ${
                                    cur === opt.value
                                      ? "btn-cyan"
                                      : "btn-secondary"
                                  }`}
                                  disabled={!canControlCat || radio.ptt}
                                  onClick={() =>
                                    void ensureLeaseAndRun("radio.set_level", {
                                      name: "AGC",
                                      value: opt.value,
                                    })
                                  }
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                {sliderLevels.length > 0 && (
                  <div class="sliders-grid">
                    {sliderLevels.map((name) => {
                      const meta = LEVEL_META[name];
                      const currentVal = settings?.levels?.[name] ?? meta.min;
                      return (
                        <DebouncedLevelSlider
                          key={name}
                          label={meta.label}
                          value={currentVal}
                          min={meta.min}
                          max={meta.max}
                          step={meta.step}
                          disabled={!canControlCat}
                          presets={meta.presets}
                          presetScale={meta.scalePct ? 100 : 1}
                          formatValue={(v) => {
                            const main = meta.scalePct
                              ? `${Math.round(v * 100)}${meta.unit}`
                              : `${Math.round(v)}${meta.unit}`;
                            if (
                              name === "RFPOWER" &&
                              settings?.rf_power_watts !== null &&
                              settings?.rf_power_watts !== undefined
                            ) {
                              return `${main} (${settings.rf_power_watts.toFixed(1)} W)`;
                            }
                            return main;
                          }}
                          onCommit={(v) =>
                            ensureLeaseAndRun("radio.set_level", {
                              name,
                              value: v,
                            })
                          }
                        />
                      );
                    })}
                  </div>
                )}

                {(supportsAtuTune ||
                  supportsAtuRead ||
                  otherFuncs.length > 0) && (
                  <div>
                    <h3 class="subhead">Transceiver Functions &amp; ATU</h3>
                    <div class="func-chips">
                      {(supportsAtuTune || supportsAtuRead) && (
                        <div class="atu-group">
                          {supportsAtuTune && (
                            <button
                              type="button"
                              data-testid="radio-info-atu-tune"
                              class="btn btn-xs btn-cyan"
                              disabled={!canControlCat || radio.ptt}
                              onClick={() =>
                                void ensureLeaseAndRun(
                                  "radio.atu_tune",
                                  {},
                                  "Internal ATU tune triggered"
                                )
                              }
                            >
                              Run ATU Tune
                            </button>
                          )}
                          {supportsAtuRead && (
                            <button
                              type="button"
                              data-testid="func-toggle-TUNER"
                              class={`btn btn-xs ${
                                tunerActive ? "btn-primary" : "btn-secondary"
                              }`}
                              disabled={
                                !canControlCat || !supportsAtuToggle || radio.ptt
                              }
                              onClick={() => {
                                if (!supportsAtuToggle) return;
                                void ensureLeaseAndRun("radio.set_func", {
                                  name: "TUNER",
                                  enabled: !tunerActive,
                                });
                              }}
                            >
                              ATU:{" "}
                              {typeof rawTunerFunc === "boolean"
                                ? rawTunerFunc
                                  ? "ON"
                                  : "BYPASS"
                                : "—"}
                            </button>
                          )}
                        </div>
                      )}

                      {otherFuncs.map((fnName) => {
                        const active = Boolean(settings?.funcs?.[fnName]);
                        return (
                          <button
                            key={fnName}
                            type="button"
                            data-testid={`func-toggle-${fnName}`}
                            class={`btn btn-xs ${
                              active ? "btn-primary" : "btn-secondary"
                            }`}
                            disabled={!canControlCat || radio.ptt}
                            onClick={() =>
                              void ensureLeaseAndRun("radio.set_func", {
                                name: fnName,
                                enabled: !active,
                              })
                            }
                          >
                            {FUNC_LABELS[fnName] ?? fnName}:{" "}
                            {active ? "ON" : "OFF"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {activeTab === "hardware" && (
        <section
          class="panel console-stack"
          aria-label="Radio Profile and Worker Configuration"
          data-testid="radio-hardware-pane"
        >
          <div class="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <p class="panel-kicker">Worker Supervision &amp; Hardware</p>
              <h2>Radio Profile, Audio &amp; `rigctld`</h2>
              <p class="muted">
                Update serial/CAT parameters, bind USB audio interface, test PTT, or supervise `rigctld`.
              </p>
            </div>
            <div class="panel-actions">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="radio-test-cat"
                disabled={!isReady}
                onClick={() =>
                  void runDirectCmd(
                    "radio.test_cat",
                    {},
                    "CAT (+f/+m) check passed"
                  )
                }
              >
                Test CAT
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="radio-test-ptt"
                disabled={!isReady}
                onClick={() =>
                  void ensureLeaseAndRun(
                    "radio.test_ptt",
                    { duration_ms: 200 },
                    "200ms PTT pulse test completed"
                  )
                }
              >
                Test PTT (200ms)
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="radio-restart-worker"
                onClick={() =>
                  void runDirectCmd("radio.restart", {}, "Worker restarted")
                }
              >
                {radio.rigctld_pid
                  ? "Restart Worker"
                  : radio.lifecycle_state === "POWERED_OFF"
                  ? "Probe Now"
                  : "Start Worker"}
              </button>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="radio-stop-worker"
                disabled={
                  radio.lifecycle_state === "CONFIGURED" ||
                  radio.lifecycle_state === "DISCONNECTED"
                }
                onClick={() =>
                  void runDirectCmd("radio.stop", {}, "Worker stopped")
                }
              >
                Stop Worker
              </button>
            </div>
          </div>

          <RadioProfileForm
            mode="edit"
            profile={radio.profile}
            hamlibModels={daemon.hamlibModels}
            usbDevices={daemon.usbDevices}
            audioDevices={daemon.audioDevices}
            submitting={profileSaving}
            feedback={profileFeedback}
            onSubmit={handleSaveProfile}
            testId="edit-radio-form"
          />

          <div class="danger-zone">
            <div>
              <strong style={{ color: "#fecaca" }}>Danger Zone</strong>
              <p class="muted" style={{ fontSize: "0.78rem" }}>
                Deleting this profile stops `rigctld` and removes saved CAT/audio bindings. Logged QSOs are preserved.
              </p>
            </div>
            <div class="panel-actions">
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm"
                    data-testid="radio-confirm-delete-btn"
                    onClick={async () => {
                      const ack = await runDirectCmd("radio.delete_profile", {});
                      if (ack.status === "ok") onDeleted();
                    }}
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  data-testid="radio-delete-btn"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete Profile
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
