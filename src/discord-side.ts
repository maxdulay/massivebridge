import { PassThrough } from "node:stream";
import { Client, Events, GatewayIntentBits, type VoiceState } from "discord.js";
import {
  joinVoiceChannel,
  entersState,
  VoiceConnectionStatus,
  EndBehaviorType,
  createAudioPlayer,
  createAudioResource,
  NoSubscriberBehavior,
  StreamType,
} from "@discordjs/voice";
import prism from "prism-media";
import { SampleQueue, mix, every, FRAME_SAMPLES } from "./audio.js";

export interface DiscordSide {
  /** One 20 ms mixed mono frame of everyone currently speaking in Discord, or null if silent. */
  pullFromDiscord(n: number): Int16Array | null;
  /** Register a Matrix audio source. Push mono 48 kHz samples into the returned queue. */
  addMatrixSource(id: string): SampleQueue;
  removeMatrixSource(id: string): void;
  stop(): Promise<void>;
}

function stereoToMono(buf: Buffer): Int16Array {
  const frames = Math.floor(buf.length / 4); // 2 channels x 2 bytes
  const out = new Int16Array(frames);
  for (let i = 0; i < frames; i++) {
    out[i] = (buf.readInt16LE(i * 4) + buf.readInt16LE(i * 4 + 2)) >> 1;
  }
  return out;
}

/**
 * Log in and wait for the gateway to be ready. The client stays up for the life of the process
 * so the bridge can watch the voice channel while it isn't connected to it.
 */
export async function createDiscordClient(token: string): Promise<Client> {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });
  // login() resolves before the gateway is ready; joining voice too early can be dropped,
  // leaving the connection stuck in "signalling" until entersState times out (AbortError).
  const ready = new Promise<void>((resolve) => client.once(Events.ClientReady, () => resolve()));
  await client.login(token);
  await ready;
  return client;
}

/** Number of non-bot users currently in the voice channel (from the voice-state cache). */
export function countDiscordHumans(client: Client, guildId: string, channelId: string): number {
  const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);
  if (!channel?.isVoiceBased()) return 0;
  return channel.members.filter((m) => !m.user.bot).size;
}

/** Call onChange whenever someone joins, leaves or moves into/out of the channel. Returns an unsubscribe. */
export function watchDiscordChannel(client: Client, channelId: string, onChange: () => void): () => void {
  const handler = (oldState: VoiceState, newState: VoiceState) => {
    if (oldState.channelId === channelId || newState.channelId === channelId) onChange();
  };
  client.on(Events.VoiceStateUpdate, handler);
  return () => client.off(Events.VoiceStateUpdate, handler);
}

export async function startDiscordSide(opts: {
  client: Client;
  guildId: string;
  channelId: string;
}): Promise<DiscordSide> {
  const { client } = opts;
  const guild = await client.guilds.fetch(opts.guildId);
  const channel = await guild.channels.fetch(opts.channelId);
  if (!channel || !channel.isVoiceBased()) {
    throw new Error(`Channel ${opts.channelId} not found or not a voice channel`);
  }
  const perms = channel.permissionsFor(guild.members.me!);
  if (!perms?.has(["ViewChannel", "Connect", "Speak"])) {
    throw new Error("Bot needs View Channel, Connect and Speak on the voice channel");
  }

  const connection = joinVoiceChannel({
    channelId: opts.channelId,
    guildId: opts.guildId,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false, // must be false or the receiver gets nothing
    selfMute: false,
  });

  // Diagnostics: these show exactly where the handshake stalls.
  connection.on("stateChange", (o, n) => console.log(`[voice] ${o.status} -> ${n.status}`));
  connection.on("error", (e) => console.error("[voice error]", e));
  connection.on("debug", (m) => console.log("[voice debug]", m));
  console.log("[voice] initial state:", connection.state.status);
  const stuckTimer = setTimeout(
    () => console.log("[voice] still in", connection.state.status, "after 10s"),
    10_000,
  );

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
  } finally {
    clearTimeout(stuckTimer);
  }

  // Reconnect handling: give Discord a few seconds to move/reconnect us, else give up.
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      connection.destroy();
    }
  });

  // ---------------------------------------------------------------- Discord -> Matrix
  const speakerQueues = new Set<SampleQueue>();      // what the mixer reads (incl. draining ones)
  const activeSpeakers = new Map<string, SampleQueue>(); // guards against duplicate subscriptions

  connection.receiver.speaking.on("start", (userId) => {
    if (activeSpeakers.has(userId)) return;

    const q = new SampleQueue();
    activeSpeakers.set(userId, q);
    speakerQueues.add(q);

    const finish = () => {
      q.ended = true;
      if (activeSpeakers.get(userId) === q) activeSpeakers.delete(userId);
    };

    const opus = connection.receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: 500 },
    });
    // 48 kHz stereo s16le, one Opus frame (960 samples) per chunk
    const decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });

    decoder.on("data", (buf: Buffer) => q.push(stereoToMono(buf)));
    decoder.once("end", finish);
    decoder.once("close", finish);
    decoder.once("error", (e: Error) => {
      console.warn(`decoder error for ${userId}:`, e.message);
      finish();
    });
    opus.once("error", (e: Error) => {
      // DAVE decrypt failures and the like surface here; drop this speaker's stream.
      console.warn(`receive error for ${userId}:`, e.message);
      decoder.destroy();
    });

    opus.pipe(decoder);
  });

  // ---------------------------------------------------------------- Matrix -> Discord
  const matrixQueues = new Map<string, SampleQueue>();

  const pcmOut = new PassThrough(); // 48 kHz stereo s16le, fed every 20 ms
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Play },
  });
  player.play(createAudioResource(pcmOut, { inputType: StreamType.Raw }));
  connection.subscribe(player);

  // Always write a frame (silence if nobody is talking). The player stops after a few
  // missed frames, so a continuous stream keeps it simple at the cost of constant silence.
  const stopOut = every(20, () => {
    const mixed = mix(matrixQueues.values(), FRAME_SAMPLES);
    const stereo = Buffer.alloc(FRAME_SAMPLES * 4);
    if (mixed) {
      for (let i = 0; i < FRAME_SAMPLES; i++) {
        stereo.writeInt16LE(mixed[i], i * 4);     // L
        stereo.writeInt16LE(mixed[i], i * 4 + 2); // R
      }
    }
    pcmOut.write(stereo);
  });

  return {
    pullFromDiscord(n) {
      const out = mix(speakerQueues, n);
      for (const q of speakerQueues) if (q.done) speakerQueues.delete(q);
      return out;
    },
    addMatrixSource(id) {
      const q = new SampleQueue();
      matrixQueues.set(id, q);
      return q;
    },
    removeMatrixSource(id) {
      matrixQueues.delete(id);
    },
    async stop() {
      stopOut();
      player.stop();
      pcmOut.end();
      connection.destroy(); // leave voice; the Discord client itself stays logged in
    },
  };
}
