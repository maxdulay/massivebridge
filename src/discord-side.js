"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDiscordClient = createDiscordClient;
exports.countDiscordHumans = countDiscordHumans;
exports.watchDiscordChannel = watchDiscordChannel;
exports.startDiscordSide = startDiscordSide;
var node_stream_1 = require("node:stream");
var discord_js_1 = require("discord.js");
var voice_1 = require("@discordjs/voice");
var prism_media_1 = require("prism-media");
var audio_js_1 = require("./audio.js");
function stereoToMono(buf) {
    var frames = Math.floor(buf.length / 4); // 2 channels x 2 bytes
    var out = new Int16Array(frames);
    for (var i = 0; i < frames; i++) {
        out[i] = (buf.readInt16LE(i * 4) + buf.readInt16LE(i * 4 + 2)) >> 1;
    }
    return out;
}
/**
 * Log in and wait for the gateway to be ready. The client stays up for the life of the process
 * so the bridge can watch the voice channel while it isn't connected to it.
 */
function createDiscordClient(token) {
    return __awaiter(this, void 0, void 0, function () {
        var client, ready;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    client = new discord_js_1.Client({
                        intents: [discord_js_1.GatewayIntentBits.Guilds, discord_js_1.GatewayIntentBits.GuildVoiceStates],
                    });
                    ready = new Promise(function (resolve) { return client.once(discord_js_1.Events.ClientReady, function () { return resolve(); }); });
                    return [4 /*yield*/, client.login(token)];
                case 1:
                    _a.sent();
                    return [4 /*yield*/, ready];
                case 2:
                    _a.sent();
                    return [2 /*return*/, client];
            }
        });
    });
}
/** Number of non-bot users currently in the voice channel (from the voice-state cache). */
function countDiscordHumans(client, guildId, channelId) {
    var _a;
    var channel = (_a = client.guilds.cache.get(guildId)) === null || _a === void 0 ? void 0 : _a.channels.cache.get(channelId);
    if (!(channel === null || channel === void 0 ? void 0 : channel.isVoiceBased()))
        return 0;
    return channel.members.filter(function (m) { return !m.user.bot; }).size;
}
/** Call onChange whenever someone joins, leaves or moves into/out of the channel. Returns an unsubscribe. */
function watchDiscordChannel(client, channelId, onChange) {
    var handler = function (oldState, newState) {
        if (oldState.channelId === channelId || newState.channelId === channelId)
            onChange();
    };
    client.on(discord_js_1.Events.VoiceStateUpdate, handler);
    return function () { return client.off(discord_js_1.Events.VoiceStateUpdate, handler); };
}
function startDiscordSide(opts) {
    return __awaiter(this, void 0, void 0, function () {
        var client, guild, channel, perms, connection, stuckTimer, speakerQueues, activeSpeakers, matrixQueues, pcmOut, player, stopOut;
        var _this = this;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    client = opts.client;
                    return [4 /*yield*/, client.guilds.fetch(opts.guildId)];
                case 1:
                    guild = _a.sent();
                    return [4 /*yield*/, guild.channels.fetch(opts.channelId)];
                case 2:
                    channel = _a.sent();
                    if (!channel || !channel.isVoiceBased()) {
                        throw new Error("Channel ".concat(opts.channelId, " not found or not a voice channel"));
                    }
                    perms = channel.permissionsFor(guild.members.me);
                    if (!(perms === null || perms === void 0 ? void 0 : perms.has(["ViewChannel", "Connect", "Speak"]))) {
                        throw new Error("Bot needs View Channel, Connect and Speak on the voice channel");
                    }
                    connection = (0, voice_1.joinVoiceChannel)({
                        channelId: opts.channelId,
                        guildId: opts.guildId,
                        adapterCreator: guild.voiceAdapterCreator,
                        selfDeaf: false, // must be false or the receiver gets nothing
                        selfMute: false,
                    });
                    // Diagnostics: these show exactly where the handshake stalls.
                    connection.on("stateChange", function (o, n) { return console.log("[voice] ".concat(o.status, " -> ").concat(n.status)); });
                    connection.on("error", function (e) { return console.error("[voice error]", e); });
                    connection.on("debug", function (m) { return console.log("[voice debug]", m); });
                    console.log("[voice] initial state:", connection.state.status);
                    stuckTimer = setTimeout(function () { return console.log("[voice] still in", connection.state.status, "after 10s"); }, 10000);
                    _a.label = 3;
                case 3:
                    _a.trys.push([3, , 5, 6]);
                    return [4 /*yield*/, (0, voice_1.entersState)(connection, voice_1.VoiceConnectionStatus.Ready, 30000)];
                case 4:
                    _a.sent();
                    return [3 /*break*/, 6];
                case 5:
                    clearTimeout(stuckTimer);
                    return [7 /*endfinally*/];
                case 6:
                    // Reconnect handling: give Discord a few seconds to move/reconnect us, else give up.
                    connection.on(voice_1.VoiceConnectionStatus.Disconnected, function () { return __awaiter(_this, void 0, void 0, function () {
                        var _a;
                        return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _b.trys.push([0, 2, , 3]);
                                    return [4 /*yield*/, Promise.race([
                                            (0, voice_1.entersState)(connection, voice_1.VoiceConnectionStatus.Signalling, 5000),
                                            (0, voice_1.entersState)(connection, voice_1.VoiceConnectionStatus.Connecting, 5000),
                                        ])];
                                case 1:
                                    _b.sent();
                                    return [3 /*break*/, 3];
                                case 2:
                                    _a = _b.sent();
                                    connection.destroy();
                                    return [3 /*break*/, 3];
                                case 3: return [2 /*return*/];
                            }
                        });
                    }); });
                    speakerQueues = new Set();
                    activeSpeakers = new Map();
                    connection.receiver.speaking.on("start", function (userId) {
                        if (activeSpeakers.has(userId))
                            return;
                        var q = new audio_js_1.SampleQueue();
                        activeSpeakers.set(userId, q);
                        speakerQueues.add(q);
                        var finish = function () {
                            q.ended = true;
                            if (activeSpeakers.get(userId) === q)
                                activeSpeakers.delete(userId);
                        };
                        var opus = connection.receiver.subscribe(userId, {
                            end: { behavior: voice_1.EndBehaviorType.AfterSilence, duration: 500 },
                        });
                        // 48 kHz stereo s16le, one Opus frame (960 samples) per chunk
                        var decoder = new prism_media_1.default.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
                        decoder.on("data", function (buf) { return q.push(stereoToMono(buf)); });
                        decoder.once("end", finish);
                        decoder.once("close", finish);
                        decoder.once("error", function (e) {
                            console.warn("decoder error for ".concat(userId, ":"), e.message);
                            finish();
                        });
                        opus.once("error", function (e) {
                            // DAVE decrypt failures and the like surface here; drop this speaker's stream.
                            console.warn("receive error for ".concat(userId, ":"), e.message);
                            decoder.destroy();
                        });
                        opus.pipe(decoder);
                    });
                    matrixQueues = new Map();
                    pcmOut = new node_stream_1.PassThrough();
                    player = (0, voice_1.createAudioPlayer)({
                        behaviors: { noSubscriber: voice_1.NoSubscriberBehavior.Play },
                    });
                    player.play((0, voice_1.createAudioResource)(pcmOut, { inputType: voice_1.StreamType.Raw }));
                    connection.subscribe(player);
                    stopOut = (0, audio_js_1.every)(20, function () {
                        var mixed = (0, audio_js_1.mix)(matrixQueues.values(), audio_js_1.FRAME_SAMPLES);
                        var stereo = Buffer.alloc(audio_js_1.FRAME_SAMPLES * 4);
                        if (mixed) {
                            for (var i = 0; i < audio_js_1.FRAME_SAMPLES; i++) {
                                stereo.writeInt16LE(mixed[i], i * 4); // L
                                stereo.writeInt16LE(mixed[i], i * 4 + 2); // R
                            }
                        }
                        pcmOut.write(stereo);
                    });
                    return [2 /*return*/, {
                            pullFromDiscord: function (n) {
                                var out = (0, audio_js_1.mix)(speakerQueues, n);
                                for (var _i = 0, speakerQueues_1 = speakerQueues; _i < speakerQueues_1.length; _i++) {
                                    var q = speakerQueues_1[_i];
                                    if (q.done)
                                        speakerQueues.delete(q);
                                }
                                return out;
                            },
                            addMatrixSource: function (id) {
                                var q = new audio_js_1.SampleQueue();
                                matrixQueues.set(id, q);
                                return q;
                            },
                            removeMatrixSource: function (id) {
                                matrixQueues.delete(id);
                            },
                            stop: function () {
                                return __awaiter(this, void 0, void 0, function () {
                                    return __generator(this, function (_a) {
                                        stopOut();
                                        player.stop();
                                        pcmOut.end();
                                        connection.destroy(); // leave voice; the Discord client itself stays logged in
                                        return [2 /*return*/];
                                    });
                                });
                            },
                        }];
            }
        });
    });
}
