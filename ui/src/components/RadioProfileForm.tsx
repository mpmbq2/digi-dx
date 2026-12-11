import { useEffect, useMemo, useState } from "preact/hooks";
import type {
  AudioDeviceSummary,
  HamlibModel,
  RadioProfile,
  UsbInventoryEntry,
} from "../types";
import { BAUD_RATES, POPULAR_MODEL_IDS } from "../utils/radioHelpers";

export interface RadioProfileInitialValues {
  name?: string;
  hamlib_model?: number;
  serial_device_key?: string;
  serial_baud_rate?: number;
  civ_address?: string;
  ptt_method?: string;
  audio_device_uid?: string;
  audio_rx_channel?: string;
  audio_tx_gain_db?: number;
  auto_connect?: boolean;
}

interface Props {
  mode: "create" | "edit";
  profile?: RadioProfile;
  initialValues?: RadioProfileInitialValues;
  hamlibModels: HamlibModel[];
  usbDevices: UsbInventoryEntry[];
  audioDevices: AudioDeviceSummary[];
  submitting?: boolean;
  submitLabel?: string;
  feedback?: { ok: boolean; text: string } | null;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
  testId?: string;
}

export function RadioProfileForm({
  mode,
  profile,
  initialValues,
  hamlibModels,
  usbDevices,
  audioDevices,
  submitting = false,
  submitLabel,
  feedback,
  onSubmit,
  testId = "radio-profile-form",
}: Props) {
  const [name, setName] = useState(
    profile?.name ?? initialValues?.name ?? ""
  );
  const [modelQuery, setModelQuery] = useState("");
  const [hamlibModel, setHamlibModel] = useState<number>(
    profile?.hamlib_model ?? initialValues?.hamlib_model ?? 2016
  );
  const [serialKey, setSerialKey] = useState<string>(
    profile?.serial_device_key ?? initialValues?.serial_device_key ?? ""
  );
  const [baudRate, setBaudRate] = useState<number>(
    profile?.serial_baud_rate ?? initialValues?.serial_baud_rate ?? 9600
  );
  const [civAddress, setCivAddress] = useState<string>(
    profile?.civ_address ?? initialValues?.civ_address ?? ""
  );
  const [pttMethod, setPttMethod] = useState<string>(
    profile?.ptt_method ?? initialValues?.ptt_method ?? "cat"
  );
  const [audioUid, setAudioUid] = useState<string>(
    profile?.audio_device_uid ?? initialValues?.audio_device_uid ?? ""
  );
  const [audioRxChannel, setAudioRxChannel] = useState<string>(
    profile?.audio_rx_channel ?? initialValues?.audio_rx_channel ?? "mono"
  );
  const [audioTxGainDb, setAudioTxGainDb] = useState<number>(
    profile?.audio_tx_gain_db ?? initialValues?.audio_tx_gain_db ?? -6
  );
  const [autoConnect, setAutoConnect] = useState<boolean>(
    profile?.auto_connect ?? initialValues?.auto_connect ?? true
  );

  useEffect(() => {
    if (mode === "edit" && profile) {
      setName(profile.name);
      setHamlibModel(profile.hamlib_model);
      setSerialKey(profile.serial_device_key ?? "");
      setBaudRate(profile.serial_baud_rate);
      setCivAddress(profile.civ_address ?? "");
      setPttMethod(profile.ptt_method);
      setAudioUid(profile.audio_device_uid ?? "");
      setAudioRxChannel(profile.audio_rx_channel ?? "mono");
      setAudioTxGainDb(profile.audio_tx_gain_db ?? -6);
      setAutoConnect(profile.auto_connect);
    }
  }, [mode, profile]);

  useEffect(() => {
    if (mode === "create" && initialValues) {
      setName(initialValues.name ?? "");
      setHamlibModel(initialValues.hamlib_model ?? 2016);
      setSerialKey(initialValues.serial_device_key ?? "");
      setBaudRate(initialValues.serial_baud_rate ?? 9600);
      setCivAddress(initialValues.civ_address ?? "");
      setPttMethod(initialValues.ptt_method ?? "cat");
      setAudioUid(initialValues.audio_device_uid ?? "");
      setAudioRxChannel(initialValues.audio_rx_channel ?? "mono");
      setAudioTxGainDb(initialValues.audio_tx_gain_db ?? -6);
      setAutoConnect(initialValues.auto_connect ?? true);
    }
  }, [mode, initialValues]);

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    const list = hamlibModels.length
      ? hamlibModels
      : [{ id: 1, manufacturer: "Hamlib", model: "Dummy", status: "Stable" }];
    if (!q) {
      const top = list.filter(
        (m) => POPULAR_MODEL_IDS.includes(m.id) || m.id === hamlibModel
      );
      const rest = list
        .filter((m) => !POPULAR_MODEL_IDS.includes(m.id) && m.id !== hamlibModel)
        .slice(0, 60);
      return [...top, ...rest];
    }
    return list
      .filter(
        (m) =>
          String(m.id).includes(q) ||
          m.manufacturer.toLowerCase().includes(q) ||
          m.model.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [hamlibModels, modelQuery, hamlibModel]);

  const duplexAudioDevices = useMemo(
    () => audioDevices.filter((a) => a.supports_input && a.supports_output),
    [audioDevices]
  );

  const serialConnected = useMemo(() => {
    if (!serialKey) return null;
    const match = usbDevices.find((u) => u.device_key === serialKey);
    return match ? match.is_connected : false;
  }, [usbDevices, serialKey]);

  const audioConnected = useMemo(() => {
    if (!audioUid) return null;
    return audioDevices.some((a) => a.device_uid === audioUid);
  }, [audioDevices, audioUid]);

  const isDirty = useMemo(() => {
    if (mode !== "edit" || !profile) return false;
    return (
      name.trim() !== profile.name ||
      Number(hamlibModel) !== profile.hamlib_model ||
      serialKey !== (profile.serial_device_key ?? "") ||
      Number(baudRate) !== profile.serial_baud_rate ||
      civAddress.trim() !== (profile.civ_address ?? "") ||
      pttMethod !== profile.ptt_method ||
      audioUid !== (profile.audio_device_uid ?? "") ||
      audioRxChannel !== (profile.audio_rx_channel ?? "mono") ||
      Number(audioTxGainDb) !== (profile.audio_tx_gain_db ?? -6) ||
      autoConnect !== profile.auto_connect
    );
  }, [
    mode,
    profile,
    name,
    hamlibModel,
    serialKey,
    baudRate,
    civAddress,
    pttMethod,
    audioUid,
    audioRxChannel,
    audioTxGainDb,
    autoConnect,
  ]);

  const handleFormSubmit = async (e: Event) => {
    e.preventDefault();
    const isDummy = Number(hamlibModel) === 1;
    const selectedAudio = audioDevices.find((a) => a.device_uid === audioUid);
    if (mode === "create") {
      await onSubmit({
        name: name.trim(),
        hamlib_model: Number(hamlibModel),
        is_dummy: isDummy,
        serial_device_key: isDummy || !serialKey ? null : serialKey,
        serial_baud_rate: Number(baudRate),
        civ_address: civAddress.trim() ? civAddress.trim() : null,
        ptt_method: pttMethod,
        audio_device_uid: selectedAudio ? selectedAudio.device_uid : null,
        audio_device_name: selectedAudio ? selectedAudio.name : null,
        audio_rx_channel: audioRxChannel,
        audio_tx_gain_db: Number(audioTxGainDb),
        auto_connect: autoConnect,
      });
    } else if (profile) {
      await onSubmit({
        radio_id: profile.radio_id,
        name: name.trim(),
        hamlib_model: Number(hamlibModel),
        is_dummy: isDummy,
        serial_device_key: isDummy ? "" : serialKey,
        serial_baud_rate: Number(baudRate),
        civ_address: civAddress.trim(),
        ptt_method: pttMethod,
        audio_device_uid: selectedAudio
          ? selectedAudio.device_uid
          : audioUid
          ? audioUid
          : "",
        audio_device_name: selectedAudio
          ? selectedAudio.name
          : audioUid
          ? profile.audio_device_name ?? ""
          : "",
        audio_rx_channel: audioRxChannel,
        audio_tx_gain_db: Number(audioTxGainDb),
        auto_connect: autoConnect,
      });
    }
  };

  const hasSavedMissingSerial =
    Boolean(serialKey) && !usbDevices.some((u) => u.device_key === serialKey);
  const hasSavedMissingAudio =
    Boolean(audioUid) && !duplexAudioDevices.some((a) => a.device_uid === audioUid);

  return (
    <form
      class="profile-form"
      data-testid={testId}
      onSubmit={(e) => void handleFormSubmit(e)}
    >
      <div class="form-section">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <h3 class="form-section-title">1. Transceiver &amp; CAT Link</h3>
          {serialConnected !== null && (
            <span class={`badge ${serialConnected ? "badge-ok" : "badge-warn"}`}>
              {serialConnected ? "USB SERIAL PLUGGED" : "USB SERIAL UNPLUGGED"}
            </span>
          )}
        </div>
        <div class="form-grid">
          <label>
            <span>Profile Name</span>
            <input
              type="text"
              data-testid="profile-name-input"
              placeholder="e.g. Icom IC-7300 (Shack)"
              value={name}
              onInput={(e) =>
                setName((e.currentTarget as HTMLInputElement).value)
              }
              required
            />
          </label>
          <label>
            <span>Serial Port (`/dev/serial/by-id`)</span>
            <select
              data-testid="profile-serial-select"
              value={serialKey}
              onChange={(e) =>
                setSerialKey((e.currentTarget as HTMLSelectElement).value)
              }
            >
              <option value="">-- Dummy / No Serial Port --</option>
              {hasSavedMissingSerial && (
                <option value={serialKey}>
                  {serialKey} (SAVED · UNPLUGGED)
                </option>
              )}
              {usbDevices.map((usb) => (
                <option key={usb.device_key} value={usb.device_key}>
                  {usb.os_path} ({usb.is_connected ? "USB PLUGGED" : "UNPLUGGED"})
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Filter Hamlib Models</span>
            <input
              type="text"
              placeholder="Search e.g. IC-7300, TS-570, 3073..."
              value={modelQuery}
              onInput={(e) =>
                setModelQuery((e.currentTarget as HTMLInputElement).value)
              }
            />
          </label>
          <label>
            <span>Hamlib Rig Model</span>
            <select
              data-testid="profile-model-select"
              value={hamlibModel}
              onChange={(e) =>
                setHamlibModel(Number((e.currentTarget as HTMLSelectElement).value))
              }
            >
              {filteredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} — {m.manufacturer} {m.model}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Baud Rate</span>
            <select
              value={baudRate}
              onChange={(e) =>
                setBaudRate(Number((e.currentTarget as HTMLSelectElement).value))
              }
            >
              {BAUD_RATES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>PTT Method</span>
            <select
              value={pttMethod}
              onChange={(e) =>
                setPttMethod((e.currentTarget as HTMLSelectElement).value)
              }
            >
              <option value="cat">CAT (+T 1)</option>
              <option value="cat_data">CAT Data (+T 3)</option>
              <option value="rts">Serial RTS</option>
              <option value="dtr">Serial DTR</option>
              <option value="vox">VOX / SignaLink</option>
            </select>
          </label>
          <label>
            <span>Icom CI-V Hex (optional)</span>
            <input
              type="text"
              placeholder="e.g. 0x94 (blank for default)"
              value={civAddress}
              onInput={(e) =>
                setCivAddress((e.currentTarget as HTMLInputElement).value)
              }
            />
          </label>
        </div>
      </div>

      <div class="form-section">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <h3 class="form-section-title">2. Audio Interface</h3>
          {audioConnected !== null && (
            <span class={`badge ${audioConnected ? "badge-ok" : "badge-warn"}`}>
              {audioConnected ? "AUDIO PRESENT" : "AUDIO UNPLUGGED"}
            </span>
          )}
        </div>
        <div class="form-grid">
          <label>
            <span>Audio Interface (USB UID)</span>
            <select
              data-testid="profile-audio-select"
              value={audioUid}
              onChange={(e) =>
                setAudioUid((e.currentTarget as HTMLSelectElement).value)
              }
            >
              <option value="">-- Unassigned / Demo Only --</option>
              {hasSavedMissingAudio && (
                <option value={audioUid}>
                  {profile?.audio_device_name ?? audioUid} (Unplugged)
                </option>
              )}
              {duplexAudioDevices.map((dev) => (
                <option key={dev.device_uid} value={dev.device_uid}>
                  {dev.usb_vid ? `[USB ${dev.usb_vid}:${dev.usb_pid}] ` : ""}
                  {dev.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>RX Audio Channel</span>
            <select
              value={audioRxChannel}
              onChange={(e) =>
                setAudioRxChannel((e.currentTarget as HTMLSelectElement).value)
              }
            >
              <option value="mono">Mono Mix</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </label>
          <label>
            <span>TX Audio Gain (dB)</span>
            <input
              type="number"
              step="1"
              min="-30"
              max="0"
              value={audioTxGainDb}
              onInput={(e) =>
                setAudioTxGainDb(Number((e.currentTarget as HTMLInputElement).value))
              }
            />
          </label>
        </div>
      </div>

      <div class="form-section">
        <h3 class="form-section-title">3. Worker Lifecycle</h3>
        <label class="checkbox-row">
          <input
            type="checkbox"
            checked={autoConnect}
            onChange={(e) =>
              setAutoConnect((e.currentTarget as HTMLInputElement).checked)
            }
          />
          <span>Auto-connect `rigctld` on startup &amp; hot-plug</span>
        </label>
        <p class="muted" style={{ fontSize: "0.78rem" }}>
          Safety: RTS &amp; DTR serial lines are forced OFF by default for CAT/VOX so opening the port will not key TX.
        </p>
      </div>

      <div class="form-actions">
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
          <button
            class="btn btn-primary"
            type="submit"
            disabled={submitting}
            data-testid="profile-submit-btn"
          >
            {submitting
              ? "Saving..."
              : submitLabel ??
                (mode === "create"
                  ? "Save & Start Radio Worker"
                  : "Save Radio Profile")}
          </button>
          {mode === "edit" && isDirty && (
            <span class="badge badge-warn" data-testid="profile-dirty-badge">
              Unsaved changes
            </span>
          )}
        </div>
        {feedback && (
          <span class={feedback.ok ? "text-ok mono" : "text-err mono"}>
            {feedback.text}
          </span>
        )}
      </div>
    </form>
  );
}
