type ServerErrorSnapshot = {
  at: number;
  scope: string;
  message: string;
};

type SimulationSnapshot = {
  runId: string;
  roomLabel: string;
  activePlayers: number;
  activeEnemies: number;
  activeLoot: number;
  deltaMs: number;
};

type MutableServerStatus = {
  startedAt: number;
  pid: number;
  port: number | null;
  runtimeFlavor: string;
  entrypoint: string | null;
  execArgs: string[];
  roomId: string | null;
  roomLabel: string | null;
  activePlayers: number;
  activeEnemies: number;
  activeLoot: number;
  lastSimulationAt: number | null;
  lastSimulationDeltaMs: number | null;
  simulationTickCount: number;
  errorCount: number;
  lastError: ServerErrorSnapshot | null;
};

function detectRuntimeDetails() {
  const entrypoint = process.argv[1] ?? null;
  const execArgs = [...process.execArgv];
  const fingerprint = [...execArgs, ...process.argv].join(" ").toLowerCase();
  const runtimeFlavor = fingerprint.includes("tsx")
    ? "tsx"
    : entrypoint?.replace(/\\/g, "/").includes("/dist/")
      ? (execArgs.includes("--watch") ? "node-dist-watch" : "node-dist")
      : "node";
  return {
    runtimeFlavor,
    entrypoint,
    execArgs,
  };
}

const runtimeDetails = detectRuntimeDetails();

const status: MutableServerStatus = {
  startedAt: Date.now(),
  pid: process.pid,
  port: null,
  runtimeFlavor: runtimeDetails.runtimeFlavor,
  entrypoint: runtimeDetails.entrypoint,
  execArgs: runtimeDetails.execArgs,
  roomId: null,
  roomLabel: null,
  activePlayers: 0,
  activeEnemies: 0,
  activeLoot: 0,
  lastSimulationAt: null,
  lastSimulationDeltaMs: null,
  simulationTickCount: 0,
  errorCount: 0,
  lastError: null,
};

function normalizeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return String(error);
}

export function markServerStarted(port: number): void {
  const details = detectRuntimeDetails();
  status.startedAt = Date.now();
  status.pid = process.pid;
  status.port = port;
  status.runtimeFlavor = details.runtimeFlavor;
  status.entrypoint = details.entrypoint;
  status.execArgs = details.execArgs;
}

export function markRoomCreated(runId: string, roomLabel: string): void {
  status.roomId = runId;
  status.roomLabel = roomLabel;
  status.activePlayers = 0;
  status.activeEnemies = 0;
  status.activeLoot = 0;
  status.lastSimulationAt = null;
  status.lastSimulationDeltaMs = null;
}

export function markRoomSnapshot(runId: string, roomLabel: string, activePlayers: number, activeEnemies: number, activeLoot: number): void {
  status.roomId = runId;
  status.roomLabel = roomLabel;
  status.activePlayers = activePlayers;
  status.activeEnemies = activeEnemies;
  status.activeLoot = activeLoot;
}

export function markRoomDisposed(runId: string): void {
  if (status.roomId !== runId) {
    return;
  }
  status.roomId = null;
  status.roomLabel = null;
  status.activePlayers = 0;
  status.activeEnemies = 0;
  status.activeLoot = 0;
  status.lastSimulationAt = null;
  status.lastSimulationDeltaMs = null;
}

export function markSimulation(snapshot: SimulationSnapshot): void {
  status.roomId = snapshot.runId;
  status.roomLabel = snapshot.roomLabel;
  status.activePlayers = snapshot.activePlayers;
  status.activeEnemies = snapshot.activeEnemies;
  status.activeLoot = snapshot.activeLoot;
  status.lastSimulationAt = Date.now();
  status.lastSimulationDeltaMs = snapshot.deltaMs;
  status.simulationTickCount += 1;
}

export function recordServerError(scope: string, error: unknown): void {
  status.errorCount += 1;
  status.lastError = {
    at: Date.now(),
    scope,
    message: normalizeErrorMessage(error),
  };
}

export function getServerStatus() {
  const now = Date.now();
  const uptimeMs = now - status.startedAt;
  const lastSimulationAgeMs = status.lastSimulationAt === null ? null : now - status.lastSimulationAt;
  const runtimeHealthy = status.runtimeFlavor !== "tsx";
  const simulationHealthy = status.activePlayers > 0
    ? lastSimulationAgeMs !== null && lastSimulationAgeMs < 1000
    : null;
  const recentError = status.lastError ? now - status.lastError.at < 5000 : false;
  const ok = runtimeHealthy && !recentError && simulationHealthy !== false;
  return {
    ok,
    pid: status.pid,
    port: status.port,
    runtimeFlavor: status.runtimeFlavor,
    runtimeHealthy,
    entrypoint: status.entrypoint,
    execArgs: status.execArgs,
    startedAt: status.startedAt,
    uptimeMs,
    roomId: status.roomId,
    roomLabel: status.roomLabel,
    activePlayers: status.activePlayers,
    activeEnemies: status.activeEnemies,
    activeLoot: status.activeLoot,
    lastSimulationAt: status.lastSimulationAt,
    lastSimulationAgeMs,
    lastSimulationDeltaMs: status.lastSimulationDeltaMs,
    simulationTickCount: status.simulationTickCount,
    simulationHealthy,
    errorCount: status.errorCount,
    lastError: status.lastError,
  };
}
