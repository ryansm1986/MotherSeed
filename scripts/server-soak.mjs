import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "colyseus.js";

const ROOM_NAME = "run_room";
const MESSAGE_INPUT = "player_input";
const MESSAGE_REQUEST_PROFILE = "request_profile";

const decoderWarnings = [];
let isTearingDown = false;
const originalWarn = console.warn.bind(console);
const originalError = console.error.bind(console);

console.warn = (...args) => {
  const text = args.map((value) => String(value)).join(" ");
  if (!isTearingDown && (text.includes("@colyseus/schema") || text.includes("refId not found") || text.includes("definition mismatch"))) {
    decoderWarnings.push(text);
  }
  originalWarn(...args);
};

console.error = (...args) => {
  const text = args.map((value) => String(value)).join(" ");
  if (!isTearingDown && (text.includes("@colyseus/schema") || text.includes("refId not found") || text.includes("definition mismatch"))) {
    decoderWarnings.push(text);
  }
  originalError(...args);
};

function toWsUrl(httpUrl) {
  return httpUrl.replace(/^http/i, "ws");
}

function mapValues(collection) {
  const entries = [];
  collection?.forEach?.((value) => entries.push(value));
  return entries;
}

function getPlayer(state, sessionId) {
  return mapValues(state?.players).find((player) => player.id === sessionId) ?? null;
}

function getEnemy(state) {
  return mapValues(state?.enemies)[0] ?? null;
}

async function fetchHealth(serverUrl) {
  const response = await fetch(`${serverUrl}/health/live`);
  const body = await response.json();
  return { status: response.status, body };
}

async function waitFor(label, predicate, timeoutMs = 6000, intervalMs = 50) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await predicate();
    if (value) {
      return value;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
}

async function main() {
  const serverUrl = process.env.MOTHERSEED_SERVER_URL ?? "http://127.0.0.1:2567";
  const wsUrl = toWsUrl(serverUrl);
  const durationMs = Number(process.env.MOTHERSEED_SOAK_DURATION_MS ?? 10000);

  const initialHealth = await fetchHealth(serverUrl);
  assert.equal(initialHealth.status, 200, `Initial health check failed: ${JSON.stringify(initialHealth.body)}`);
  assert.notEqual(
    initialHealth.body.runtimeFlavor,
    "tsx",
    `Server is running under tsx watch, which is a known bad runtime for state sync: ${JSON.stringify(initialHealth.body)}`,
  );

  const client = new Client(wsUrl);
  const room = await client.joinOrCreate(ROOM_NAME, {
    profileId: `soak-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    displayName: "Soak Harness",
  });

  room.onMessage("profile", () => {});
  room.send(MESSAGE_REQUEST_PROFILE, {});

  try {
    await waitFor("player state", () => getPlayer(room.state, room.sessionId));
    await waitFor("enemy state", () => getEnemy(room.state));

    const startPlayer = getPlayer(room.state, room.sessionId);
    const startEnemy = getEnemy(room.state);
    let lastPlayerX = startPlayer.x;
    let lastEnemyX = startEnemy.x;
    let playerMoved = false;
    let enemyMoved = false;

    const iterations = Math.ceil(durationMs / 250);
    for (let index = 0; index < iterations; index += 1) {
      room.send(MESSAGE_INPUT, {
        seq: index,
        moveX: index < Math.min(12, iterations / 2) ? 1 : 0,
        moveZ: 0,
        aimX: 1,
        aimZ: 0,
        dodge: false,
        interact: false,
      });
      await sleep(250);

      const player = getPlayer(room.state, room.sessionId);
      const enemy = getEnemy(room.state);

      assert.ok(player, "Lost local player state during soak");
      assert.ok(enemy, "Lost enemy state during soak");

      if (Math.abs(player.x - lastPlayerX) > 0.05) {
        playerMoved = true;
      }
      if (Math.abs(enemy.x - lastEnemyX) > 0.05) {
        enemyMoved = true;
      }

      lastPlayerX = player.x;
      lastEnemyX = enemy.x;
    }

    const finalHealth = await fetchHealth(serverUrl);
    assert.equal(finalHealth.status, 200, `Final health check failed: ${JSON.stringify(finalHealth.body)}`);
    assert.equal(finalHealth.body.simulationHealthy, true, `Simulation unhealthy after soak: ${JSON.stringify(finalHealth.body)}`);
    assert.equal(playerMoved, true, "Player state never advanced during soak");
    assert.equal(enemyMoved, true, "Enemy state never advanced during soak");
    assert.equal(decoderWarnings.length, 0, `Decoder warnings detected: ${decoderWarnings.slice(0, 4).join(" | ")}`);

    console.log(JSON.stringify({
      ok: true,
      serverUrl,
      durationMs,
      runtimeFlavor: finalHealth.body.runtimeFlavor,
      entrypoint: finalHealth.body.entrypoint,
      playerMoved,
      enemyMoved,
      simulationTickCount: finalHealth.body.simulationTickCount,
      lastSimulationAgeMs: finalHealth.body.lastSimulationAgeMs,
    }, null, 2));
  } finally {
    isTearingDown = true;
    room.connection?.close?.();
    await sleep(150);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
