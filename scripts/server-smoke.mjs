import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "colyseus.js";

const ROOM_NAME = "run_room";
const MESSAGE_INPUT = "player_input";
const MESSAGE_REQUEST_PROFILE = "request_profile";
let isTearingDown = false;
const originalWarn = console.warn.bind(console);
const originalError = console.error.bind(console);

console.warn = (...args) => {
  if (!isTearingDown) {
    originalWarn(...args);
  }
};

console.error = (...args) => {
  if (!isTearingDown) {
    originalError(...args);
  }
};

function toWsUrl(httpUrl) {
  return httpUrl.replace(/^http/i, "ws");
}

function mapValues(collection) {
  const entries = [];
  collection?.forEach?.((value) => {
    entries.push(value);
  });
  return entries;
}

async function fetchJson(url) {
  const response = await fetch(url);
  const body = await response.json();
  return { status: response.status, body };
}

async function waitFor(label, predicate, timeoutMs = 5000, intervalMs = 50) {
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

function findPlayer(state, sessionId) {
  return mapValues(state?.players).find((player) => player.id === sessionId) ?? null;
}

function findEnemy(state) {
  return mapValues(state?.enemies)[0] ?? null;
}

async function sendMovement(room, aim, repeats = 12) {
  for (let index = 0; index < repeats; index += 1) {
    room.send(MESSAGE_INPUT, {
      seq: index,
      moveX: 1,
      moveZ: 0,
      aimX: aim.x,
      aimZ: aim.z,
      dodge: false,
      interact: false,
    });
    await sleep(75);
  }
}

async function main() {
  const serverUrl = process.env.MOTHERSEED_SERVER_URL ?? "http://127.0.0.1:2567";
  const wsUrl = toWsUrl(serverUrl);

  const initialHealth = await fetchJson(`${serverUrl}/health/live`);
  assert.equal(initialHealth.status, 200, `Server health check failed: ${JSON.stringify(initialHealth.body)}`);
  assert.notEqual(
    initialHealth.body.runtimeFlavor,
    "tsx",
    `Server is running under tsx watch, which is a known bad runtime for state sync: ${JSON.stringify(initialHealth.body)}`,
  );

  const client = new Client(wsUrl);
  const profileId = `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const room = await client.joinOrCreate(ROOM_NAME, {
    profileId,
    displayName: "Smoke Harness",
  });

  let latestProfile = null;
  room.onMessage("profile", (profile) => {
    latestProfile = profile;
  });
  room.send(MESSAGE_REQUEST_PROFILE, {});

  try {
    await waitFor("initial profile", () => latestProfile, 6000);
    const localPlayer = await waitFor("local player state", () => findPlayer(room.state, room.sessionId), 6000);
    const firstEnemy = await waitFor("enemy population", () => findEnemy(room.state), 6000);
    const beforeMove = { x: localPlayer.x, z: localPlayer.z };
    const beforeHealth = await fetchJson(`${serverUrl}/health/live`);

    await sendMovement(room, {
      x: firstEnemy.x - localPlayer.x,
      z: firstEnemy.z - localPlayer.z,
    });

    const movedPlayer = await waitFor(
      "player movement",
      () => {
        const current = findPlayer(room.state, room.sessionId);
        if (!current) {
          return null;
        }
        const distance = Math.hypot(current.x - beforeMove.x, current.z - beforeMove.z);
        return distance > 0.35 ? { current, distance } : null;
      },
      5000,
      80,
    );

    const afterHealth = await fetchJson(`${serverUrl}/health/live`);
    assert.equal(afterHealth.status, 200, `Live health degraded: ${JSON.stringify(afterHealth.body)}`);
    assert.equal(afterHealth.body.activePlayers >= 1, true, `Expected activePlayers >= 1, got ${afterHealth.body.activePlayers}`);
    assert.equal(afterHealth.body.simulationHealthy, true, `Simulation unhealthy: ${JSON.stringify(afterHealth.body)}`);
    assert.equal(
      afterHealth.body.simulationTickCount > beforeHealth.body.simulationTickCount,
      true,
      `Simulation tick count did not advance: before=${beforeHealth.body.simulationTickCount} after=${afterHealth.body.simulationTickCount}`,
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          serverUrl,
          sessionId: room.sessionId,
          profileId,
          runtimeFlavor: afterHealth.body.runtimeFlavor,
          entrypoint: afterHealth.body.entrypoint,
          movedDistance: Number(movedPlayer.distance.toFixed(2)),
          beforePosition: beforeMove,
          afterPosition: {
            x: Number(movedPlayer.current.x.toFixed(2)),
            z: Number(movedPlayer.current.z.toFixed(2)),
          },
          simulationTickCount: afterHealth.body.simulationTickCount,
          lastSimulationAgeMs: afterHealth.body.lastSimulationAgeMs,
        },
        null,
        2,
      ),
    );
  } finally {
    try {
      isTearingDown = true;
      room.connection?.close?.();
      await sleep(100);
    } catch {
      isTearingDown = true;
      room.connection?.close?.();
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
