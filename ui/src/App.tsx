import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { AddRadioModal } from "./components/AddRadioModal";
import { EventStreamDrawer } from "./components/EventStreamDrawer";
import { LogbookPanel } from "./components/LogbookPanel";
import { RadioConfigPage } from "./components/RadioConfigPage";
import type { RadioProfileInitialValues } from "./components/RadioProfileForm";
import { RadioSplash } from "./components/RadioSplash";
import {
  StationSystemDrawer,
  type StationSystemTab,
} from "./components/StationSystemDrawer";
import { useDaemonSocket } from "./hooks/useDaemonSocket";
import { getOperatingMode, type OperatingModeId } from "./modes/registry";
import type { UsbInventoryEntry } from "./types";
import { suggestModelForUsb } from "./utils/radioHelpers";

type Route =
  | { view: "splash" }
  | { view: "radio"; radioId: string }
  | { view: "mode"; radioId: string; modeId: OperatingModeId }
  | { view: "logbook" }
  | { view: "legacy-modern-ft8" };

function parseHashRoute(hash: string): Route {
  const clean = hash.replace(/^#/, "");
  if (clean === "/logbook") {
    return { view: "logbook" };
  }
  if (clean === "/modern-ft8") {
    return { view: "legacy-modern-ft8" };
  }
  const modeMatch = clean.match(/^\/radio\/([^/]+)\/mode\/([^/]+)$/);
  if (modeMatch) {
    const radioId = decodeURIComponent(modeMatch[1]);
    const modeDef = getOperatingMode(decodeURIComponent(modeMatch[2]));
    if (modeDef) {
      return { view: "mode", radioId, modeId: modeDef.id };
    }
    return { view: "radio", radioId };
  }
  const legacyRadioMatch = clean.match(
    /^\/radio\/([^/]+)\/(info|ft8|modern-ft8)$/
  );
  if (legacyRadioMatch) {
    const radioId = decodeURIComponent(legacyRadioMatch[1]);
    const legacyTab = legacyRadioMatch[2];
    if (legacyTab === "info") {
      return { view: "radio", radioId };
    }
    return { view: "mode", radioId, modeId: "ft8" };
  }
  const radioMatch = clean.match(/^\/radio\/([^/]+)$/);
  if (radioMatch) {
    return {
      view: "radio",
      radioId: decodeURIComponent(radioMatch[1]),
    };
  }
  return { view: "splash" };
}

function routeToHash(route: Route): string {
  switch (route.view) {
    case "splash":
      return "#/";
    case "radio":
      return `#/radio/${encodeURIComponent(route.radioId)}`;
    case "mode":
      return `#/radio/${encodeURIComponent(route.radioId)}/mode/${encodeURIComponent(
        route.modeId
      )}`;
    case "logbook":
      return "#/logbook";
    case "legacy-modern-ft8":
      return "#/modern-ft8";
  }
}

export function App() {
  const daemon = useDaemonSocket();
  const [route, setRoute] = useState<Route>(() =>
    parseHashRoute(window.location.hash)
  );
  const [eventsOpen, setEventsOpen] = useState(false);
  const [systemDrawerOpen, setSystemDrawerOpen] = useState(false);
  const [systemDrawerTab, setSystemDrawerTab] =
    useState<StationSystemTab>("station");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalInitial, setAddModalInitial] = useState<
    RadioProfileInitialValues | undefined
  >(undefined);

  const lastNonLogbookRouteRef = useRef<Route>({ view: "splash" });

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((next: Route) => {
    if (next.view !== "logbook" && next.view !== "legacy-modern-ft8") {
      lastNonLogbookRouteRef.current = next;
    }
    const targetHash = routeToHash(next);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute(next);
  }, []);

  // Redirect legacy #/modern-ft8 hash once initial daemon state has arrived
  useEffect(() => {
    if (route.view !== "legacy-modern-ft8") return;
    const loaded =
      daemon.radios.length > 0 ||
      daemon.lastHeartbeatAt !== null ||
      daemon.health !== null;
    if (!loaded) return;

    const targetRadioId =
      daemon.session?.radio_id ??
      daemon.radios.find((r) => r.lifecycle_state === "READY")?.profile
        .radio_id ??
      daemon.radios[0]?.profile.radio_id ??
      null;

    if (targetRadioId) {
      navigate({ view: "mode", radioId: targetRadioId, modeId: "ft8" });
    } else {
      navigate({ view: "splash" });
    }
  }, [
    route.view,
    daemon.radios,
    daemon.session?.radio_id,
    daemon.lastHeartbeatAt,
    daemon.health,
    navigate,
  ]);

  const openSystemDrawer = useCallback((tab: StationSystemTab) => {
    setEventsOpen(false);
    setSystemDrawerTab(tab);
    setSystemDrawerOpen(true);
  }, []);

  const openAddModal = useCallback(
    (initial?: RadioProfileInitialValues) => {
      setAddModalInitial(initial);
      setAddModalOpen(true);
    },
    []
  );

  const handleAssignUsbFromDrawer = useCallback(
    (usb: UsbInventoryEntry) => {
      const suggested = suggestModelForUsb(usb);
      const label = usb.product || usb.manufacturer || "Transceiver";
      const usbDuplex = daemon.audioDevices.find(
        (a) => a.supports_input && a.supports_output && Boolean(a.usb_vid)
      );
      setSystemDrawerOpen(false);
      openAddModal({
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
    },
    [daemon.audioDevices, openAddModal]
  );

  const routeRadioId =
    route.view === "radio" || route.view === "mode" ? route.radioId : null;
  const activeRadio = routeRadioId
    ? daemon.radios.find((r) => r.profile.radio_id === routeRadioId) ?? null
    : null;
  const activeMode =
    route.view === "mode" ? getOperatingMode(route.modeId) : null;
  const isFullViewport = Boolean(activeMode?.fullViewport && activeRadio);
  const isModernFt8 = Boolean(activeMode?.id === "ft8" && activeRadio);

  const stationCall = daemon.station?.callsign?.trim() ?? "";
  const stationGrid = daemon.station?.grid?.trim().slice(0, 4) ?? "";
  const stationConfigured = Boolean(stationCall && stationGrid);
  const preflightStatus = daemon.preflight?.overall_status ?? null;
  const preflightDot =
    preflightStatus === "ok"
      ? "ok"
      : preflightStatus === "ok_with_warnings"
      ? "warn"
      : preflightStatus === "fatal"
      ? "fail"
      : "info";

  const backTarget = lastNonLogbookRouteRef.current;
  const backLabel =
    backTarget.view === "mode"
      ? "← Back to Mode Console"
      : backTarget.view === "radio"
      ? "← Back to Radio Config"
      : "← Back to Transceivers";

  return (
    <div
      class={`app-shell ${
        isFullViewport ? "app-shell--full-viewport" : ""
      } ${isModernFt8 ? "app-shell--modern-ft8" : ""}`}
    >
      <header class="topbar">
        <div class="topbar-left">
          <button
            type="button"
            class="brand-btn"
            data-testid="nav-home"
            onClick={() => navigate({ view: "splash" })}
          >
            <span class="brand-mark">DX</span>
            <span class="brand-title">Digi-Dx</span>
          </button>

          <nav class="breadcrumb" aria-label="Breadcrumb Navigation">
            <span class="crumb-sep">/</span>
            <button
              type="button"
              data-testid="nav-radios"
              class={`crumb-btn ${
                route.view === "splash" ? "is-current" : ""
              }`}
              onClick={() => navigate({ view: "splash" })}
            >
              Transceivers
            </button>

            {(route.view === "radio" || route.view === "mode") && (
              <>
                <span class="crumb-sep">›</span>
                <button
                  type="button"
                  data-testid="crumb-radio-config"
                  class={`crumb-btn ${
                    route.view === "radio" ? "is-current" : ""
                  }`}
                  onClick={() =>
                    navigate({ view: "radio", radioId: route.radioId })
                  }
                >
                  {activeRadio?.profile.name ?? route.radioId}
                </button>
                {daemon.radios.length > 1 && (
                  <select
                    class="crumb-select"
                    aria-label="Switch Transceiver"
                    value={route.radioId}
                    onChange={(e) => {
                      const nextId = (e.currentTarget as HTMLSelectElement)
                        .value;
                      if (!nextId) return;
                      if (route.view === "mode") {
                        navigate({
                          view: "mode",
                          radioId: nextId,
                          modeId: route.modeId,
                        });
                      } else {
                        navigate({ view: "radio", radioId: nextId });
                      }
                    }}
                  >
                    {daemon.radios.map((r) => (
                      <option
                        key={r.profile.radio_id}
                        value={r.profile.radio_id}
                      >
                        {r.profile.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}

            {route.view === "mode" && (
              <>
                <span class="crumb-sep">›</span>
                <span class="crumb-current" data-testid="crumb-mode">
                  {activeMode?.shortLabel ?? route.modeId.toUpperCase()}
                </span>
              </>
            )}

            {route.view === "logbook" && (
              <>
                <span class="crumb-sep">›</span>
                <span class="crumb-current">Logbook</span>
              </>
            )}
          </nav>
        </div>

        <div class="topbar-right">
          <button
            type="button"
            class={`util-chip ${stationConfigured ? "" : "is-warn"}`}
            data-testid="open-station-drawer"
            title="Station Callsign, Grid & Auth Settings"
            onClick={() => openSystemDrawer("station")}
          >
            <span class={`status-dot ${stationConfigured ? "ok" : "warn"}`} />
            <span>
              {stationConfigured
                ? `${stationCall} · ${stationGrid}`
                : "Set Callsign"}
            </span>
          </button>

          <button
            type="button"
            data-testid="nav-logbook"
            class={`btn btn-sm ${
              route.view === "logbook" ? "btn-cyan" : "btn-secondary"
            }`}
            onClick={() => {
              navigate({ view: "logbook" });
              void daemon.refreshQsos(false);
              void daemon.refreshQsos(true);
              void daemon.refreshQrzStatus();
            }}
          >
            Logbook
          </button>

          <button
            type="button"
            class={`util-chip ${
              preflightStatus === "fatal"
                ? "is-fail"
                : preflightStatus === "ok_with_warnings"
                ? "is-warn"
                : ""
            }`}
            data-testid="open-system-drawer"
            title="Daemon Health, Preflight & USB/Audio Hardware"
            onClick={() => openSystemDrawer("diagnostics")}
          >
            <span class={`status-dot ${preflightDot}`} />
            <span>
              {preflightStatus === "fatal"
                ? "System Fail"
                : preflightStatus === "ok_with_warnings"
                ? "System Warn"
                : "System"}
            </span>
          </button>

          <span
            class={`conn-indicator ${
              daemon.connectionState === "connected" ? "is-live" : ""
            }`}
            title={`WebSocket: ${daemon.connectionState}`}
          >
            <span class="dot" />
            <span>
              {daemon.connectionState === "connected"
                ? "WS"
                : daemon.connectionState}
            </span>
          </span>

          <button
            type="button"
            class={`btn btn-sm ${eventsOpen ? "btn-cyan" : "btn-secondary"}`}
            data-testid="toggle-events-btn"
            onClick={() => {
              setSystemDrawerOpen(false);
              setEventsOpen((o) => !o);
            }}
          >
            Events ({daemon.events.length})
          </button>
        </div>
      </header>

      {daemon.session?.active && daemon.session.is_demo && (
        <div class="demo-banner" data-testid="demo-banner" role="alert">
          <strong>DEMO MODE ACTIVE</strong> — Simulated `QQ*` peer station (no RF transmitted; isolated from real QSO log and ADIF exports · scale{" "}
          {daemon.slotClock?.scale ?? 1}x)
        </div>
      )}

      <main class="main-content">
        {route.view === "splash" && (
          <RadioSplash
            daemon={daemon}
            onOpenRadioConfig={(radioId) =>
              navigate({ view: "radio", radioId })
            }
            onOpenMode={(radioId, modeId) =>
              navigate({ view: "mode", radioId, modeId })
            }
            onOpenAddModal={openAddModal}
            onOpenSystemDrawer={openSystemDrawer}
          />
        )}

        {(route.view === "radio" || route.view === "mode") && !activeRadio && (
          <section class="panel" data-testid="radio-not-found">
            <div class="panel-header">
              <div>
                <p class="panel-kicker">Profile Lookup</p>
                <h2>Radio Not Found</h2>
                <p class="muted">
                  Waiting for profile `{route.radioId}` or it was deleted.
                </p>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                onClick={() => navigate({ view: "splash" })}
              >
                ← Back to Transceivers
              </button>
            </div>
          </section>
        )}

        {route.view === "radio" && activeRadio && (
          <RadioConfigPage
            daemon={daemon}
            radio={activeRadio}
            onOpenMode={(modeId) =>
              navigate({
                view: "mode",
                radioId: activeRadio.profile.radio_id,
                modeId,
              })
            }
            onDeleted={() => navigate({ view: "splash" })}
          />
        )}

        {route.view === "mode" &&
          activeRadio &&
          activeMode &&
          activeMode.render({
            daemon,
            radio: activeRadio,
            onBackToSplash: () => navigate({ view: "splash" }),
          })}

        {route.view === "logbook" && (
          <LogbookPanel
            realQsos={daemon.realQsos}
            demoQsos={daemon.demoQsos}
            qrzStatus={daemon.qrzStatus}
            authRequired={daemon.authRequired}
            authToken={daemon.authToken}
            onAuthTokenChange={daemon.setAuthToken}
            onSendCommand={daemon.sendCommand}
            onRefresh={daemon.refreshQsos}
            onRefreshQrz={daemon.refreshQrzStatus}
            backLabel={backLabel}
            onBack={() => navigate(backTarget)}
          />
        )}
      </main>

      <StationSystemDrawer
        isOpen={systemDrawerOpen}
        activeTab={systemDrawerTab}
        onTabChange={setSystemDrawerTab}
        onClose={() => setSystemDrawerOpen(false)}
        daemon={daemon}
        onAssignUsb={handleAssignUsbFromDrawer}
      />

      <EventStreamDrawer
        events={daemon.events}
        actor={daemon.actor}
        isOpen={eventsOpen}
        onClose={() => setEventsOpen(false)}
      />

      <AddRadioModal
        isOpen={addModalOpen}
        daemon={daemon}
        initialValues={addModalInitial}
        onClose={() => setAddModalOpen(false)}
      />
    </div>
  );
}
