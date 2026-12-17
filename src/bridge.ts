import { createClient, ClientEvent, SyncState, type MatrixClient } from "matrix-js-sdk";
import { MatrixRTCSession, MatrixRTCSessionEvent } from "matrix-js-sdk/lib/matrixrtc"; // if this doesn't resolve, try the package root
import type { Logger } from "matrix-js-sdk/lib/logger";
import loglevel from "loglevel";
import {
  Room as LkRoom,
  RoomEvent,
  TrackKind,
  TrackSource,
  TrackPublishOptions,
  AudioSource,
  AudioStream,
  AudioFrame,
  LocalAudioTrack,
} from "@livekit/rtc-node";
import type { Client as DiscordClient } from "discord.js";
import {
  createDiscordClient,
  countDiscordHumans,
  watchDiscordChannel,
  startDiscordSide,
} from "./discord-side.js";
import { SAMPLE_RATE, FRAME_MS, FRAME_SAMPLES, every } from "./audio.js";

process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", e));

const env = (k: string, fallback?: string) => {
  const v = process.env[k] ?? fallback;
  if (!v) throw new Error(`Missing env var ${k}`);
  return v;
};

const HS = env("HS_URL");
const USER_ID = env("USER_ID");
const DEVICE_ID = env("DEVICE_ID");
const TOKEN = env("ACCESS_TOKEN");
const ROOM_ID = env("ROOM_ID"); // unencrypted room
const DISCORD_GUILD_ID = env("DISCORD_GUILD_ID");
const DISCORD_CHANNEL_ID = env("DISCORD_CHANNEL_ID");

// Which lk-jwt-service endpoint to use:
//   "auto"    try the MSC4195 /get_token endpoint first, fall back to the legacy /sfu/get
//   "msc4195" /get_token only
//   "legacy"  /sfu/get only
const JWT_MODE = env("LK_JWT_MODE", "auto");

// How long both sides must stay empty before the bridge disconnects (avoids flapping on quick rejoins).
const IDLE_GRACE_MS = Number(env("IDLE_GRACE_MS", "15000"));
// How long to wait before retrying after a failed start.
const RETRY_MS = 10_000;
// Safety net in case a presence event is missed.
const POLL_MS = 10_000;

const SLOT = { application: "m.call", id: "ROOM" };
const SLOT_ID = `${SLOT.application}#${SLOT.id}`; // "m.call#ROOM"
const MEMBER_ID = `${USER_ID}:${DEVICE_ID}`;     // must match the memberId we pass to session.join()

const noop = (): void => {};

const quietLogger: Logger = {
  trace: noop,
  debug: noop,
  info: noop,
  warn: noop,
  error: (...msg) => console.error(...msg),
  getChild: () => quietLogger, // children inherit the same filtering
};

loglevel.getLogger("matrix").setLevel("error", false);

/** Print which MatrixRTC-related features the homeserver advertises (diagnostic only). */
async function logServerSupport() {
  try {
    const res = await fetch(`${HS}/_matrix/client/versions`);
    const v = (await res.json()) as { unstable_features?: Record<string, boolean> };
    const keys = Object.entries(v.unstable_features ?? {})
      .filter(([k, on]) => on && /4143|4140|4354/.test(k))
      .map(([k]) => k);
    console.log(
      "[matrix] homeserver advertises:",
      keys.length ? keys.join(", ") : "none of MSC4143 / MSC4140 / MSC4354",
    );
  } catch (e) {
    console.warn("[matrix] could not read /versions:", e);
  }
}

async function getLivekitJoin(client: MatrixClient, svc: string) {
  const openid = await client.getOpenIdToken();
  const modes =
    JWT_MODE === "legacy" ? ["legacy"] : JWT_MODE === "msc4195" ? ["msc4195"] : ["msc4195", "legacy"];

  let lastError: Error | undefined;
  for (const mode of modes) {
    const path = mode === "legacy" ? "/sfu/get" : "/get_token";
    const body =
      mode === "legacy"
        ? // The legacy endpoint rejects unknown fields, so send exactly these three and nothing else.
          { room: ROOM_ID, openid_token: openid, device_id: DEVICE_ID }
        : {
            room_id: ROOM_ID,
            slot_id: SLOT_ID,
            openid_token: openid,
            member: { id: MEMBER_ID, claimed_user_id: USER_ID, claimed_device_id: DEVICE_ID },
          };

    const res = await fetch(`${svc}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      console.log(`[lk] got token from ${svc}${path}`);
      return (await res.json()) as { url: string; jwt: string };
    }
    lastError = new Error(`${svc}${path}: ${res.status} ${await res.text()}`);
    console.warn("[lk] token request failed:", lastError.message);
  }
  throw lastError!;
}

interface BridgeContext {
  client: MatrixClient;
  session: MatrixRTCSession;
  discordClient: DiscordClient;
  serviceUrl: string;
  preferred: { type: string; livekit_service_url: string; livekit_alias: string };
}

interface RunningBridge {
  stop(): Promise<void>;
}

/**
 * Connect everything: join the Discord voice channel, join the MatrixRTC call, connect to LiveKit and start
 * moving audio. Returns a handle whose stop() undoes all of it. If startup fails part-way, whatever was
 * already started is torn down before the error is rethrown.
 */
async function startBridge(ctx: BridgeContext): Promise<RunningBridge> {
  const { client, session, discordClient, serviceUrl, preferred } = ctx;

  const cleanups: Array<() => Promise<unknown> | unknown> = [];
  const stop = async () => {
    for (const cleanup of cleanups.reverse()) {
      try {
        await cleanup();
      } catch (e) {
        console.warn("[bridge] cleanup error:", e);
      }
    }
    cleanups.length = 0;
  };

  try {
    // ------------------------------------------------------------ Discord voice
    const discord = await startDiscordSide({
      client: discordClient,
      guildId: DISCORD_GUILD_ID,
      channelId: DISCORD_CHANNEL_ID,
    });
    cleanups.push(() => discord.stop());

    // ------------------------------------------------------------ Matrix call membership
    session.join(
      { userId: USER_ID, deviceId: DEVICE_ID, memberId: MEMBER_ID },
      [preferred],
      {
        manageMediaKeys: false,
        membershipEventExpiryMs: 4 * 60 * 60 * 1000,
        delayedLeaveEventDelayMs: 8000, // needs MSC4140 support on the homeserver
      },
    );
    cleanups.push(() => session.leave(5000));

    // ------------------------------------------------------------ LiveKit
    // One LiveKit connection per distinct SFU (keyed by lk-jwt-service URL).
    const sfus = new Map<string, Promise<LkRoom>>();
    cleanups.push(() =>
      Promise.allSettled([...sfus.values()].map((p) => p.then((r) => r.disconnect()))),
    );

    function connectSfu(svc: string): Promise<LkRoom> {
      let p = sfus.get(svc);
      if (p) return p;

      p = (async () => {
        const { url, jwt } = await getLivekitJoin(client, svc);
        const r = new LkRoom();
        const label = new URL(svc).host;

        // Diagnostics: if "remote participants" stays 0, the bot is on a different SFU/room than the callers.
        r.on(RoomEvent.ParticipantConnected, (pt) => console.log(`[lk ${label}] participant joined:`, pt.identity));
        r.on(RoomEvent.TrackPublished, (pub, pt) => console.log(`[lk ${label}] track published:`, pt.identity, pub.kind));

        // Matrix -> Discord: one queue per remote audio track.
        r.on(RoomEvent.TrackSubscribed, (track, pub, pt) => {
          if (track.kind !== TrackKind.KIND_AUDIO) return;
          const id = `${label}/${pt.identity}/${pub.sid}`;
          console.log(`[lk ${label}] audio subscribed:`, id);

          const q = discord.addMatrixSource(id);
          (async () => {
            const stream = new AudioStream(track, SAMPLE_RATE, 1); // mono 48 kHz int16
            for await (const frame of stream) q.push(frame.data.slice()); // copy: buffers may be reused
          })()
            .catch((e) => console.warn(`[lk ${label}] audio stream error:`, e))
            .finally(() => discord.removeMatrixSource(id));
        });

        r.on(RoomEvent.Disconnected, () => {
          console.warn(`[lk ${label}] disconnected`);
          sfus.delete(svc); // allows a reconnect on the next membership change
        });

        await r.connect(url, jwt);
        console.log(`[lk ${label}] connected; remote participants: ${r.remoteParticipants.size}`);
        return r;
      })();

      sfus.set(svc, p);
      p.catch((e) => {
        console.error(`[lk] connect to ${svc} failed:`, e);
        sfus.delete(svc);
      });
      return p;
    }

    // Connect to the SFU each remote member publishes on.
    const syncSfus = () => {
      for (const m of session.memberships) {
        if (m.userId === USER_ID && m.deviceId === DEVICE_ID) continue;
        const t = m.getTransport() as { livekit_service_url?: string } | undefined;
        if (!t?.livekit_service_url) {
          console.log("[matrix] member without a livekit transport:", m.userId, JSON.stringify(m.transports));
          continue;
        }
        connectSfu(t.livekit_service_url).catch(() => {});
      }
    };

    // Our own SFU first: this is where we publish.
    const ownRoom = await connectSfu(serviceUrl);

    // ------------------------------------------------------------ Discord -> Matrix
    const source = new AudioSource(SAMPLE_RATE, 1);
    const track = LocalAudioTrack.createAudioTrack("bridge", source);
    const opts = new TrackPublishOptions();
    opts.source = TrackSource.SOURCE_MICROPHONE;
    await ownRoom.localParticipant!.publishTrack(track, opts);

    const stopPublishing = every(FRAME_MS, () => {
      const pcm = discord.pullFromDiscord(FRAME_SAMPLES) ?? new Int16Array(FRAME_SAMPLES);
      void source.captureFrame(new AudioFrame(pcm, SAMPLE_RATE, 1, FRAME_SAMPLES)).catch(() => {});
    });
    cleanups.push(stopPublishing);

    // Follow membership changes, and do an initial pass for members already in the call.
    const onMembers = () => syncSfus();
    session.on(MatrixRTCSessionEvent.MembershipsChanged, onMembers);
    cleanups.push(() => session.off(MatrixRTCSessionEvent.MembershipsChanged, onMembers));
    syncSfus();

    console.log("[bridge] started");
    return {
      stop: async () => {
        console.log("[bridge] stopping");
        await stop();
        console.log("[bridge] stopped");
      },
    };
  } catch (e) {
    await stop();
    throw e;
  }
}

async function main() {
  await logServerSupport();

  // ---------------------------------------------------------------- Always-on: watching both sides
  const discordClient = await createDiscordClient(env("DISCORD_TOKEN"));

  const client = createClient({ baseUrl: HS, accessToken: TOKEN, userId: USER_ID, deviceId: DEVICE_ID, logger: quietLogger });
  await client.startClient({ initialSyncLimit: 1 });
  await new Promise<void>((resolve) =>
    client.on(ClientEvent.Sync, (s) => s === SyncState.Syncing && resolve()),
  );
  await client.joinRoom(ROOM_ID).catch(() => {});
  const room = client.getRoom(ROOM_ID)!;

  const wk = client.getClientWellKnown();
  const wkFocus = wk?.["org.matrix.msc4143.rtc_foci"]?.find((f: any) => f.type === "livekit");
  const serviceUrl: string | undefined = process.env.LK_SERVICE_URL ?? wkFocus?.livekit_service_url;
  if (!serviceUrl) throw new Error("No livekit focus in .well-known; set LK_SERVICE_URL");

  // Our own transport: where WE publish. Everyone else publishes on their own transport(s).
  const preferred = { type: "livekit", livekit_service_url: serviceUrl, livekit_alias: ROOM_ID };

  // A session object tracks who is in the call even while we haven't joined it.
  const session = MatrixRTCSession.sessionForSlot(client, room, SLOT);
  await session.initialMembershipCalculated;

  const ctx: BridgeContext = { client, session, discordClient, serviceUrl, preferred };

  // ---------------------------------------------------------------- Presence
  const matrixOthers = () =>
    session.memberships.filter((m) => !(m.userId === USER_ID && m.deviceId === DEVICE_ID)).length;
  const discordHumans = () => countDiscordHumans(discordClient, DISCORD_GUILD_ID, DISCORD_CHANNEL_ID);

  // ---------------------------------------------------------------- Controller
  let running: RunningBridge | null = null;
  let idleSince: number | null = null;
  let idleTimer: NodeJS.Timeout | null = null;
  let retryAfter = 0;

  let busy = false;
  let dirty = false;

  async function step() {
    const m = matrixOthers();
    const d = discordHumans();
    const occupied = m + d > 0;

    if (occupied) {
      idleSince = null;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = null;

      if (!running && Date.now() >= retryAfter) {
        console.log(`[bridge] activity detected (matrix: ${m}, discord: ${d}); starting`);
        try {
          running = await startBridge(ctx);
        } catch (e) {
          console.error(`[bridge] start failed; retrying in ${RETRY_MS / 1000}s:`, e);
          retryAfter = Date.now() + RETRY_MS;
          setTimeout(() => void evaluate(), RETRY_MS + 50);
        }
      }
    } else if (running) {
      idleSince ??= Date.now();
      const left = IDLE_GRACE_MS - (Date.now() - idleSince);
      if (left <= 0) {
        console.log("[bridge] both sides empty; stopping");
        const r = running;
        running = null;
        idleSince = null;
        await r.stop();
      } else {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => void evaluate(), left + 50);
      }
    }
  }

  // Serialises start/stop: events that arrive while a step is running trigger one more pass afterwards.
  async function evaluate(): Promise<void> {
    if (busy) {
      dirty = true;
      return;
    }
    busy = true;
    try {
      do {
        dirty = false;
        await step();
      } while (dirty);
    } catch (e) {
      console.error("[bridge] controller error:", e);
    } finally {
      busy = false;
    }
  }

  const unwatchDiscord = watchDiscordChannel(discordClient, DISCORD_CHANNEL_ID, () => void evaluate());
  session.on(MatrixRTCSessionEvent.MembershipsChanged, () => void evaluate());
  const poll = setInterval(() => void evaluate(), POLL_MS);

  // ---------------------------------------------------------------- Shutdown
  const shutdown = async () => {
    clearInterval(poll);
    if (idleTimer) clearTimeout(idleTimer);
    unwatchDiscord();
    // Wait for any in-flight start/stop, then stop whatever is running.
    while (busy) await new Promise((r) => setTimeout(r, 100));
    await running?.stop().catch(() => {});
    await discordClient.destroy();
    client.stopClient();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  console.log(`[bridge] idle; waiting for someone in the Matrix call or Discord channel (matrix: ${matrixOthers()}, discord: ${discordHumans()})`);
  void evaluate();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
