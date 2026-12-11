import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

function findBrowserExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const pwRoot = path.join(os.homedir(), ".cache", "ms-playwright");
  if (fs.existsSync(pwRoot)) {
    const entries = fs.readdirSync(pwRoot).sort().reverse();
    for (const dir of entries) {
      const candidates = [
        path.join(pwRoot, dir, "chrome-linux", "chrome"),
        path.join(pwRoot, dir, "chrome-linux64", "chrome"),
        path.join(pwRoot, dir, "chrome-linux", "headless_shell"),
        path.join(pwRoot, dir, "chrome-linux64", "headless_shell"),
      ];
      for (const c of candidates) {
        if (fs.existsSync(c)) return c;
      }
    }
  }
  for (const sysBin of [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]) {
    if (fs.existsSync(sysBin)) return sysBin;
  }
  throw new Error(
    "No Chromium / Google Chrome executable found for Playwright smoke test"
  );
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(
    `Daemon at ${baseUrl} did not become healthy within ${timeoutMs}ms`
  );
}

async function main() {
  const repoRoot = path.resolve(import.meta.dirname, "..", "..");
  const binPath = process.env.DIGI_DX_BIN
    ? path.resolve(process.env.DIGI_DX_BIN)
    : path.join(repoRoot, "target", "release", "digi-dx");
  if (!fs.existsSync(binPath)) {
    throw new Error(
      `Binary not found at ${binPath}; run 'make build' (or set DIGI_DX_BIN)`
    );
  }

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "digi-dx-pw-"));
  const port = 18799;
  const baseUrl = `http://127.0.0.1:${port}`;
  const daemonProc = spawn(
    binPath,
    ["serve", "--bind", "127.0.0.1", "--port", String(port), "--data-dir", tmpData],
    {
      cwd: os.tmpdir(),
      env: { ...process.env, DIGI_DX_DATA_DIR: tmpData },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let daemonLogs = "";
  daemonProc.stdout.on("data", (d) => {
    daemonLogs += d.toString();
  });
  daemonProc.stderr.on("data", (d) => {
    daemonLogs += d.toString();
  });

  let browser;
  try {
    const health = await waitForHealth(baseUrl);
    assert.equal(health.status, "ok");

    const executablePath = findBrowserExecutable();
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });

    const page = await browser.newPage({
      viewport: { width: 1360, height: 900 },
    });
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. Lands on Radio Fleet Splash screen & inspect Station/System drawer tabs
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="setup-splash"]');

    await page.click('[data-testid="open-station-drawer"]');
    await page.waitForSelector('[data-testid="station-system-drawer"]');
    await page.waitForSelector('[data-testid="station-callsign-input"]');
    await page.click('[data-testid="drawer-tab-diagnostics"]');
    await page.waitForSelector('[aria-label="Daemon System Health"]');
    await page.click('[data-testid="drawer-tab-hardware"]');
    await page.waitForSelector('[aria-label="Audio Interfaces Inventory"]');
    await page.click('[data-testid="station-system-drawer-close"]');
    await page.waitForSelector('[data-testid="station-system-drawer"]', {
      state: "detached",
    });

    // 2. Add Dummy Rig (-m 1), wait for READY, click card into Radio Config Hub
    await page.click('[data-testid="add-dummy-btn"]');
    await page.waitForSelector('[data-testid^="open-radio-config-"]', {
      timeout: 10000,
    });
    await page.waitForFunction(
      () => {
        const card = document.querySelector('[data-testid^="radio-card-"]');
        return card && card.textContent && card.textContent.includes("READY");
      },
      { timeout: 10000 }
    );

    await page.click('[data-testid^="open-radio-config-"]');
    await page.waitForSelector('[data-testid="radio-config-page"]');
    assert.match(page.url(), /#\/radio\/[^/]+$/);

    // 3. Verify Mode Launcher + FT8 mode card, toggle TUNER in Rig Controls, inspect Hardware & Profile tab
    await page.waitForSelector('[data-testid="mode-launcher"]');
    await page.waitForSelector('[data-testid="mode-card-ft8"]');
    await page.waitForSelector('[data-testid="func-toggle-TUNER"]', {
      timeout: 10000,
    });
    await page.click('[data-testid="func-toggle-TUNER"]');
    await page.waitForFunction(
      () => {
        const btn = document.querySelector('[data-testid="func-toggle-TUNER"]');
        return btn && btn.textContent && btn.textContent.includes("ON");
      },
      { timeout: 5000 }
    );

    await page.click('[data-testid="radio-tab-hardware"]');
    await page.waitForSelector('[data-testid="edit-radio-form"]');
    await page.waitForSelector('[data-testid="radio-test-cat"]');
    await page.click('[data-testid="radio-tab-controls"]');
    await page.waitForSelector('[data-testid="radio-controls-pane"]');

    // 4. Launch FT8 Mode Console and verify full-viewport fit (zero outer overflow)
    await page.click('[data-testid="launch-mode-ft8"]');
    await page.waitForSelector('[data-testid="modern-ft8-console"]');
    assert.match(page.url(), /#\/radio\/[^/]+\/mode\/ft8$/);

    const overflowCheck = await page.evaluate(() => ({
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
    }));
    assert(
      overflowCheck.scrollH <= overflowCheck.innerH + 2,
      `Outer viewport overflowed (${overflowCheck.scrollH} > ${overflowCheck.innerH})`
    );

    // 5. Tune 20m, start 20x Demo Session, verify waterfall/roster/feed, complete a QSO
    await page.selectOption('[data-testid="mft8-band-select"]', "20m");
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="mft8-dial-freq"]');
        return el && el.textContent && el.textContent.includes("14.074000");
      },
      { timeout: 5000 }
    );

    await page.click('[data-testid="mft8-demo-toggle"]');
    await page.selectOption('[data-testid="mft8-demo-scale"]', "20");
    await page.click('[data-testid="mft8-start-demo"]');
    await page.waitForSelector('[data-testid="demo-banner"]', {
      timeout: 10000,
    });
    const bannerText = await page.textContent('[data-testid="demo-banner"]');
    assert.match(bannerText ?? "", /DEMO MODE ACTIVE/);

    await page.waitForSelector('[data-testid="mft8-roster-row"]', {
      timeout: 10000,
    });
    await page.waitForSelector('[data-testid="mft8-feed-row"]', {
      timeout: 10000,
    });
    await page.waitForSelector('[data-testid="mft8-waterfall-canvas"]', {
      timeout: 10000,
    });

    await page.click('[data-testid="mft8-roster-call-btn"]');
    await page.waitForFunction(
      () => {
        const chip = document.querySelector('[data-testid="mft8-logged-chip"]');
        const lbl =
          document.querySelector('[data-testid="mft8-session-drawer-label"]')
            ?.textContent ?? "";
        return Boolean(chip) || /Logged This Session \([1-9]/.test(lbl);
      },
      { timeout: 15000 }
    );

    // 6. Verify Logbook & Demo Isolation + Mode column
    await page.click('[data-testid="nav-logbook"]');
    await page.waitForSelector('[data-testid="push-qrz-btn"]', {
      timeout: 5000,
    });
    await page.waitForSelector('[data-testid="qrz-settings-toggle"]', {
      timeout: 5000,
    });
    await page.click('[data-testid="tab-demo-log"]');
    await page.waitForSelector('[data-testid="demo-qso-row"]', {
      timeout: 15000,
    });
    const demoRowText = await page.textContent('[data-testid="demo-qso-row"]');
    assert.match(demoRowText ?? "", /QQ0DEMO/);
    assert.match(demoRowText ?? "", /FT8/);
    assert.match(demoRowText ?? "", /QQ\d/);

    const adifRes = await fetch(`${baseUrl}/api/v1/qsos/export.adi`);
    assert.equal(adifRes.status, 200);
    const adifText = await adifRes.text();
    assert(adifText.includes("<EOH>"), "ADIF header missing");
    assert(!adifText.includes("<EOR>"), "Demo QSO leaked into ADIF export");
    assert(!adifText.includes("QQ"), "QQ callsign leaked into ADIF export");

    const qrzRes = await fetch(`${baseUrl}/api/v1/qrz/status`);
    assert.equal(qrzRes.status, 200);
    const qrzJson = await qrzRes.json();
    assert.equal(
      qrzJson.pending_count,
      0,
      "Demo QSO leaked into QRZ pending count"
    );
    assert.equal(qrzJson.failed_count, 0);
    assert.equal(qrzJson.synced_count, 0);

    // 7. Return to Splash, verify active-session shortcut jumps back into FT8, then stop session
    await page.click('[data-testid="nav-radios"]');
    await page.waitForSelector('[data-testid^="resume-mode-ft8-"]', {
      timeout: 5000,
    });
    await page.click('[data-testid^="resume-mode-ft8-"]');
    await page.waitForSelector('[data-testid="modern-ft8-console"]', {
      timeout: 5000,
    });

    await page.click('[data-testid="mft8-stop-session"]');
    await page.waitForSelector('[data-testid="demo-banner"]', {
      state: "detached",
      timeout: 10000,
    });

    // 8. Toggle Events overlay open & closed inside FT8 Mode Console
    await page.click('[data-testid="toggle-events-btn"]');
    await page.waitForSelector('[data-testid="event-stream-drawer"]');
    await page.click('[data-testid="event-stream-drawer-close"]');
    await page.waitForSelector('[data-testid="event-stream-drawer"]', {
      state: "detached",
    });

    assert.deepEqual(
      consoleErrors,
      [],
      `Console errors: ${consoleErrors.join("; ")}`
    );
    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    console.log("PLAYWRIGHT_SMOKE_OK", { demoRowText: demoRowText?.trim() });
  } finally {
    if (browser) await browser.close();
    if (daemonProc.exitCode === null) {
      daemonProc.kill("SIGTERM");
      await new Promise((resolve) => {
        const t = setTimeout(() => {
          daemonProc.kill("SIGKILL");
          resolve();
        }, 5000);
        daemonProc.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    fs.rmSync(tmpData, { recursive: true, force: true });
    if (daemonProc.exitCode !== 0 && daemonProc.exitCode !== null) {
      console.error("Daemon logs:\n", daemonLogs);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
