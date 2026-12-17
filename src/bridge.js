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
var __asyncValues = (this && this.__asyncValues) || function (o) {
    if (!Symbol.asyncIterator) throw new TypeError("Symbol.asyncIterator is not defined.");
    var m = o[Symbol.asyncIterator], i;
    return m ? m.call(o) : (o = typeof __values === "function" ? __values(o) : o[Symbol.iterator](), i = {}, verb("next"), verb("throw"), verb("return"), i[Symbol.asyncIterator] = function () { return this; }, i);
    function verb(n) { i[n] = o[n] && function (v) { return new Promise(function (resolve, reject) { v = o[n](v), settle(resolve, reject, v.done, v.value); }); }; }
    function settle(resolve, reject, d, v) { Promise.resolve(v).then(function(v) { resolve({ value: v, done: d }); }, reject); }
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
var matrix_js_sdk_1 = require("matrix-js-sdk");
var matrixrtc_1 = require("matrix-js-sdk/lib/matrixrtc"); // if this doesn't resolve, try the package root
var rtc_node_1 = require("@livekit/rtc-node");
var discord_side_js_1 = require("./discord-side.js");
var audio_js_1 = require("./audio.js");
process.on("unhandledRejection", function (e) { return console.error("[unhandledRejection]", e); });
var env = function (k, fallback) {
    var _a;
    var v = (_a = process.env[k]) !== null && _a !== void 0 ? _a : fallback;
    if (!v)
        throw new Error("Missing env var ".concat(k));
    return v;
};
var HS = env("HS_URL");
var USER_ID = env("USER_ID");
var DEVICE_ID = env("DEVICE_ID");
var TOKEN = env("ACCESS_TOKEN");
var ROOM_ID = env("ROOM_ID"); // unencrypted room
var DISCORD_GUILD_ID = env("DISCORD_GUILD_ID");
var DISCORD_CHANNEL_ID = env("DISCORD_CHANNEL_ID");
// Which lk-jwt-service endpoint to use:
//   "auto"    try the MSC4195 /get_token endpoint first, fall back to the legacy /sfu/get
//   "msc4195" /get_token only
//   "legacy"  /sfu/get only
var JWT_MODE = env("LK_JWT_MODE", "auto");
// How long both sides must stay empty before the bridge disconnects (avoids flapping on quick rejoins).
var IDLE_GRACE_MS = Number(env("IDLE_GRACE_MS", "15000"));
// How long to wait before retrying after a failed start.
var RETRY_MS = 10000;
// Safety net in case a presence event is missed.
var POLL_MS = 10000;
var SLOT = { application: "m.call", id: "ROOM" };
var SLOT_ID = "".concat(SLOT.application, "#").concat(SLOT.id); // "m.call#ROOM"
var MEMBER_ID = "".concat(USER_ID, ":").concat(DEVICE_ID); // must match the memberId we pass to session.join()
/** Print which MatrixRTC-related features the homeserver advertises (diagnostic only). */
function logServerSupport() {
    return __awaiter(this, void 0, void 0, function () {
        var res, v, keys, e_1;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 3, , 4]);
                    return [4 /*yield*/, fetch("".concat(HS, "/_matrix/client/versions"))];
                case 1:
                    res = _b.sent();
                    return [4 /*yield*/, res.json()];
                case 2:
                    v = (_b.sent());
                    keys = Object.entries((_a = v.unstable_features) !== null && _a !== void 0 ? _a : {})
                        .filter(function (_a) {
                        var k = _a[0], on = _a[1];
                        return on && /4143|4140|4354/.test(k);
                    })
                        .map(function (_a) {
                        var k = _a[0];
                        return k;
                    });
                    console.log("[matrix] homeserver advertises:", keys.length ? keys.join(", ") : "none of MSC4143 / MSC4140 / MSC4354");
                    return [3 /*break*/, 4];
                case 3:
                    e_1 = _b.sent();
                    console.warn("[matrix] could not read /versions:", e_1);
                    return [3 /*break*/, 4];
                case 4: return [2 /*return*/];
            }
        });
    });
}
function getLivekitJoin(client, svc) {
    return __awaiter(this, void 0, void 0, function () {
        var openid, modes, lastError, _i, modes_1, mode, path, body, res, _a, _b, _c;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0: return [4 /*yield*/, client.getOpenIdToken()];
                case 1:
                    openid = _d.sent();
                    modes = JWT_MODE === "legacy" ? ["legacy"] : JWT_MODE === "msc4195" ? ["msc4195"] : ["msc4195", "legacy"];
                    _i = 0, modes_1 = modes;
                    _d.label = 2;
                case 2:
                    if (!(_i < modes_1.length)) return [3 /*break*/, 8];
                    mode = modes_1[_i];
                    path = mode === "legacy" ? "/sfu/get" : "/get_token";
                    body = mode === "legacy"
                        ? // The legacy endpoint rejects unknown fields, so send exactly these three and nothing else.
                            { room: ROOM_ID, openid_token: openid, device_id: DEVICE_ID }
                        : {
                            room_id: ROOM_ID,
                            slot_id: SLOT_ID,
                            openid_token: openid,
                            member: { id: MEMBER_ID, claimed_user_id: USER_ID, claimed_device_id: DEVICE_ID },
                        };
                    return [4 /*yield*/, fetch("".concat(svc).concat(path), {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(body),
                        })];
                case 3:
                    res = _d.sent();
                    if (!res.ok) return [3 /*break*/, 5];
                    console.log("[lk] got token from ".concat(svc).concat(path));
                    return [4 /*yield*/, res.json()];
                case 4: return [2 /*return*/, (_d.sent())];
                case 5:
                    _a = Error.bind;
                    _c = (_b = "".concat(svc).concat(path, ": ").concat(res.status, " ")).concat;
                    return [4 /*yield*/, res.text()];
                case 6:
                    lastError = new (_a.apply(Error, [void 0, _c.apply(_b, [_d.sent()])]))();
                    console.warn("[lk] token request failed:", lastError.message);
                    _d.label = 7;
                case 7:
                    _i++;
                    return [3 /*break*/, 2];
                case 8: throw lastError;
            }
        });
    });
}
/**
 * Connect everything: join the Discord voice channel, join the MatrixRTC call, connect to LiveKit and start
 * moving audio. Returns a handle whose stop() undoes all of it. If startup fails part-way, whatever was
 * already started is torn down before the error is rethrown.
 */
function startBridge(ctx) {
    return __awaiter(this, void 0, void 0, function () {
        function connectSfu(svc) {
            var _this = this;
            var p = sfus_1.get(svc);
            if (p)
                return p;
            p = (function () { return __awaiter(_this, void 0, void 0, function () {
                var _a, url, jwt, r, label;
                var _this = this;
                return __generator(this, function (_b) {
                    switch (_b.label) {
                        case 0: return [4 /*yield*/, getLivekitJoin(client, svc)];
                        case 1:
                            _a = _b.sent(), url = _a.url, jwt = _a.jwt;
                            r = new rtc_node_1.Room();
                            label = new URL(svc).host;
                            // Diagnostics: if "remote participants" stays 0, the bot is on a different SFU/room than the callers.
                            r.on(rtc_node_1.RoomEvent.ParticipantConnected, function (pt) { return console.log("[lk ".concat(label, "] participant joined:"), pt.identity); });
                            r.on(rtc_node_1.RoomEvent.TrackPublished, function (pub, pt) { return console.log("[lk ".concat(label, "] track published:"), pt.identity, pub.kind); });
                            // Matrix -> Discord: one queue per remote audio track.
                            r.on(rtc_node_1.RoomEvent.TrackSubscribed, function (track, pub, pt) {
                                if (track.kind !== rtc_node_1.TrackKind.KIND_AUDIO)
                                    return;
                                var id = "".concat(label, "/").concat(pt.identity, "/").concat(pub.sid);
                                console.log("[lk ".concat(label, "] audio subscribed:"), id);
                                var q = discord_1.addMatrixSource(id);
                                (function () { return __awaiter(_this, void 0, void 0, function () {
                                    var stream, _a, stream_1, stream_1_1, frame, e_3_1;
                                    var _b, e_3, _c, _d;
                                    return __generator(this, function (_e) {
                                        switch (_e.label) {
                                            case 0:
                                                stream = new rtc_node_1.AudioStream(track, audio_js_1.SAMPLE_RATE, 1);
                                                _e.label = 1;
                                            case 1:
                                                _e.trys.push([1, 6, 7, 12]);
                                                _a = true, stream_1 = __asyncValues(stream);
                                                _e.label = 2;
                                            case 2: return [4 /*yield*/, stream_1.next()];
                                            case 3:
                                                if (!(stream_1_1 = _e.sent(), _b = stream_1_1.done, !_b)) return [3 /*break*/, 5];
                                                _d = stream_1_1.value;
                                                _a = false;
                                                frame = _d;
                                                q.push(frame.data.slice()); // copy: buffers may be reused
                                                _e.label = 4;
                                            case 4:
                                                _a = true;
                                                return [3 /*break*/, 2];
                                            case 5: return [3 /*break*/, 12];
                                            case 6:
                                                e_3_1 = _e.sent();
                                                e_3 = { error: e_3_1 };
                                                return [3 /*break*/, 12];
                                            case 7:
                                                _e.trys.push([7, , 10, 11]);
                                                if (!(!_a && !_b && (_c = stream_1.return))) return [3 /*break*/, 9];
                                                return [4 /*yield*/, _c.call(stream_1)];
                                            case 8:
                                                _e.sent();
                                                _e.label = 9;
                                            case 9: return [3 /*break*/, 11];
                                            case 10:
                                                if (e_3) throw e_3.error;
                                                return [7 /*endfinally*/];
                                            case 11: return [7 /*endfinally*/];
                                            case 12: return [2 /*return*/];
                                        }
                                    });
                                }); })()
                                    .catch(function (e) { return console.warn("[lk ".concat(label, "] audio stream error:"), e); })
                                    .finally(function () { return discord_1.removeMatrixSource(id); });
                            });
                            r.on(rtc_node_1.RoomEvent.Disconnected, function () {
                                console.warn("[lk ".concat(label, "] disconnected"));
                                sfus_1.delete(svc); // allows a reconnect on the next membership change
                            });
                            return [4 /*yield*/, r.connect(url, jwt, { autoSubscribe: true })];
                        case 2:
                            _b.sent();
                            console.log("[lk ".concat(label, "] connected; remote participants: ").concat(r.remoteParticipants.size));
                            return [2 /*return*/, r];
                    }
                });
            }); })();
            sfus_1.set(svc, p);
            p.catch(function (e) {
                console.error("[lk] connect to ".concat(svc, " failed:"), e);
                sfus_1.delete(svc);
            });
            return p;
        }
        var client, session, discordClient, serviceUrl, preferred, cleanups, stop, discord_1, sfus_1, syncSfus_1, ownRoom, source_1, track, opts, stopPublishing, onMembers_1, e_2;
        var _this = this;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    client = ctx.client, session = ctx.session, discordClient = ctx.discordClient, serviceUrl = ctx.serviceUrl, preferred = ctx.preferred;
                    cleanups = [];
                    stop = function () { return __awaiter(_this, void 0, void 0, function () {
                        var _i, _a, cleanup, e_4;
                        return __generator(this, function (_b) {
                            switch (_b.label) {
                                case 0:
                                    _i = 0, _a = cleanups.reverse();
                                    _b.label = 1;
                                case 1:
                                    if (!(_i < _a.length)) return [3 /*break*/, 6];
                                    cleanup = _a[_i];
                                    _b.label = 2;
                                case 2:
                                    _b.trys.push([2, 4, , 5]);
                                    return [4 /*yield*/, cleanup()];
                                case 3:
                                    _b.sent();
                                    return [3 /*break*/, 5];
                                case 4:
                                    e_4 = _b.sent();
                                    console.warn("[bridge] cleanup error:", e_4);
                                    return [3 /*break*/, 5];
                                case 5:
                                    _i++;
                                    return [3 /*break*/, 1];
                                case 6:
                                    cleanups.length = 0;
                                    return [2 /*return*/];
                            }
                        });
                    }); };
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, 5, , 7]);
                    return [4 /*yield*/, (0, discord_side_js_1.startDiscordSide)({
                            client: discordClient,
                            guildId: DISCORD_GUILD_ID,
                            channelId: DISCORD_CHANNEL_ID,
                        })];
                case 2:
                    discord_1 = _a.sent();
                    cleanups.push(function () { return discord_1.stop(); });
                    // ------------------------------------------------------------ Matrix call membership
                    session.join({ userId: USER_ID, deviceId: DEVICE_ID, memberId: MEMBER_ID }, [preferred], {
                        manageMediaKeys: false,
                        membershipEventExpiryMs: 4 * 60 * 60 * 1000,
                        delayedLeaveEventDelayMs: 8000, // needs MSC4140 support on the homeserver
                    });
                    cleanups.push(function () { return session.leave(5000); });
                    sfus_1 = new Map();
                    cleanups.push(function () {
                        return Promise.allSettled(__spreadArray([], sfus_1.values(), true).map(function (p) { return p.then(function (r) { return r.disconnect(); }); }));
                    });
                    syncSfus_1 = function () {
                        for (var _i = 0, _a = session.memberships; _i < _a.length; _i++) {
                            var m = _a[_i];
                            if (m.userId === USER_ID && m.deviceId === DEVICE_ID)
                                continue;
                            var t = m.getTransport();
                            if (!(t === null || t === void 0 ? void 0 : t.livekit_service_url)) {
                                console.log("[matrix] member without a livekit transport:", m.userId, JSON.stringify(m.transports));
                                continue;
                            }
                            connectSfu(t.livekit_service_url).catch(function () { });
                        }
                    };
                    return [4 /*yield*/, connectSfu(serviceUrl)];
                case 3:
                    ownRoom = _a.sent();
                    source_1 = new rtc_node_1.AudioSource(audio_js_1.SAMPLE_RATE, 1);
                    track = rtc_node_1.LocalAudioTrack.createAudioTrack("bridge", source_1);
                    opts = new rtc_node_1.TrackPublishOptions();
                    opts.source = rtc_node_1.TrackSource.SOURCE_MICROPHONE;
                    return [4 /*yield*/, ownRoom.localParticipant.publishTrack(track, opts)];
                case 4:
                    _a.sent();
                    stopPublishing = (0, audio_js_1.every)(audio_js_1.FRAME_MS, function () {
                        var _a;
                        var pcm = (_a = discord_1.pullFromDiscord(audio_js_1.FRAME_SAMPLES)) !== null && _a !== void 0 ? _a : new Int16Array(audio_js_1.FRAME_SAMPLES);
                        void source_1.captureFrame(new rtc_node_1.AudioFrame(pcm, audio_js_1.SAMPLE_RATE, 1, audio_js_1.FRAME_SAMPLES)).catch(function () { });
                    });
                    cleanups.push(stopPublishing);
                    onMembers_1 = function () { return syncSfus_1(); };
                    session.on(matrixrtc_1.MatrixRTCSessionEvent.MembershipsChanged, onMembers_1);
                    cleanups.push(function () { return session.off(matrixrtc_1.MatrixRTCSessionEvent.MembershipsChanged, onMembers_1); });
                    syncSfus_1();
                    console.log("[bridge] started");
                    return [2 /*return*/, {
                            stop: function () { return __awaiter(_this, void 0, void 0, function () {
                                return __generator(this, function (_a) {
                                    switch (_a.label) {
                                        case 0:
                                            console.log("[bridge] stopping");
                                            return [4 /*yield*/, stop()];
                                        case 1:
                                            _a.sent();
                                            console.log("[bridge] stopped");
                                            return [2 /*return*/];
                                    }
                                });
                            }); },
                        }];
                case 5:
                    e_2 = _a.sent();
                    return [4 /*yield*/, stop()];
                case 6:
                    _a.sent();
                    throw e_2;
                case 7: return [2 /*return*/];
            }
        });
    });
}
function main() {
    return __awaiter(this, void 0, void 0, function () {
        function step() {
            return __awaiter(this, void 0, void 0, function () {
                var m, d, occupied, e_5, left, r;
                return __generator(this, function (_a) {
                    switch (_a.label) {
                        case 0:
                            m = matrixOthers();
                            d = discordHumans();
                            occupied = m + d > 0;
                            if (!occupied) return [3 /*break*/, 5];
                            idleSince = null;
                            if (idleTimer)
                                clearTimeout(idleTimer);
                            idleTimer = null;
                            if (!(!running && Date.now() >= retryAfter)) return [3 /*break*/, 4];
                            console.log("[bridge] activity detected (matrix: ".concat(m, ", discord: ").concat(d, "); starting"));
                            _a.label = 1;
                        case 1:
                            _a.trys.push([1, 3, , 4]);
                            return [4 /*yield*/, startBridge(ctx)];
                        case 2:
                            running = _a.sent();
                            return [3 /*break*/, 4];
                        case 3:
                            e_5 = _a.sent();
                            console.error("[bridge] start failed; retrying in ".concat(RETRY_MS / 1000, "s:"), e_5);
                            retryAfter = Date.now() + RETRY_MS;
                            setTimeout(function () { return void evaluate(); }, RETRY_MS + 50);
                            return [3 /*break*/, 4];
                        case 4: return [3 /*break*/, 8];
                        case 5:
                            if (!running) return [3 /*break*/, 8];
                            idleSince !== null && idleSince !== void 0 ? idleSince : (idleSince = Date.now());
                            left = IDLE_GRACE_MS - (Date.now() - idleSince);
                            if (!(left <= 0)) return [3 /*break*/, 7];
                            console.log("[bridge] both sides empty; stopping");
                            r = running;
                            running = null;
                            idleSince = null;
                            return [4 /*yield*/, r.stop()];
                        case 6:
                            _a.sent();
                            return [3 /*break*/, 8];
                        case 7:
                            if (idleTimer)
                                clearTimeout(idleTimer);
                            idleTimer = setTimeout(function () { return void evaluate(); }, left + 50);
                            _a.label = 8;
                        case 8: return [2 /*return*/];
                    }
                });
            });
        }
        // Serialises start/stop: events that arrive while a step is running trigger one more pass afterwards.
        function evaluate() {
            return __awaiter(this, void 0, void 0, function () {
                var e_6;
                return __generator(this, function (_a) {
                    switch (_a.label) {
                        case 0:
                            if (busy) {
                                dirty = true;
                                return [2 /*return*/];
                            }
                            busy = true;
                            _a.label = 1;
                        case 1:
                            _a.trys.push([1, 6, 7, 8]);
                            _a.label = 2;
                        case 2:
                            dirty = false;
                            return [4 /*yield*/, step()];
                        case 3:
                            _a.sent();
                            _a.label = 4;
                        case 4:
                            if (dirty) return [3 /*break*/, 2];
                            _a.label = 5;
                        case 5: return [3 /*break*/, 8];
                        case 6:
                            e_6 = _a.sent();
                            console.error("[bridge] controller error:", e_6);
                            return [3 /*break*/, 8];
                        case 7:
                            busy = false;
                            return [7 /*endfinally*/];
                        case 8: return [2 /*return*/];
                    }
                });
            });
        }
        var discordClient, client, room, wk, wkFocus, serviceUrl, preferred, session, ctx, matrixOthers, discordHumans, running, idleSince, idleTimer, retryAfter, busy, dirty, unwatchDiscord, poll, shutdown;
        var _this = this;
        var _a, _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0: return [4 /*yield*/, logServerSupport()];
                case 1:
                    _c.sent();
                    return [4 /*yield*/, (0, discord_side_js_1.createDiscordClient)(env("DISCORD_TOKEN"))];
                case 2:
                    discordClient = _c.sent();
                    client = (0, matrix_js_sdk_1.createClient)({ baseUrl: HS, accessToken: TOKEN, userId: USER_ID, deviceId: DEVICE_ID });
                    return [4 /*yield*/, client.startClient({ initialSyncLimit: 1 })];
                case 3:
                    _c.sent();
                    return [4 /*yield*/, new Promise(function (resolve) {
                            return client.on(matrix_js_sdk_1.ClientEvent.Sync, function (s) { return s === matrix_js_sdk_1.SyncState.Syncing && resolve(); });
                        })];
                case 4:
                    _c.sent();
                    return [4 /*yield*/, client.joinRoom(ROOM_ID).catch(function () { })];
                case 5:
                    _c.sent();
                    room = client.getRoom(ROOM_ID);
                    wk = client.getClientWellKnown();
                    wkFocus = (_a = wk === null || wk === void 0 ? void 0 : wk["org.matrix.msc4143.rtc_foci"]) === null || _a === void 0 ? void 0 : _a.find(function (f) { return f.type === "livekit"; });
                    serviceUrl = (_b = process.env.LK_SERVICE_URL) !== null && _b !== void 0 ? _b : wkFocus === null || wkFocus === void 0 ? void 0 : wkFocus.livekit_service_url;
                    if (!serviceUrl)
                        throw new Error("No livekit focus in .well-known; set LK_SERVICE_URL");
                    preferred = { type: "livekit", livekit_service_url: serviceUrl, livekit_alias: ROOM_ID };
                    session = matrixrtc_1.MatrixRTCSession.sessionForSlot(client, room, SLOT);
                    return [4 /*yield*/, session.initialMembershipCalculated];
                case 6:
                    _c.sent();
                    ctx = { client: client, session: session, discordClient: discordClient, serviceUrl: serviceUrl, preferred: preferred };
                    matrixOthers = function () {
                        return session.memberships.filter(function (m) { return !(m.userId === USER_ID && m.deviceId === DEVICE_ID); }).length;
                    };
                    discordHumans = function () { return (0, discord_side_js_1.countDiscordHumans)(discordClient, DISCORD_GUILD_ID, DISCORD_CHANNEL_ID); };
                    running = null;
                    idleSince = null;
                    idleTimer = null;
                    retryAfter = 0;
                    busy = false;
                    dirty = false;
                    unwatchDiscord = (0, discord_side_js_1.watchDiscordChannel)(discordClient, DISCORD_CHANNEL_ID, function () { return void evaluate(); });
                    session.on(matrixrtc_1.MatrixRTCSessionEvent.MembershipsChanged, function () { return void evaluate(); });
                    poll = setInterval(function () { return void evaluate(); }, POLL_MS);
                    shutdown = function () { return __awaiter(_this, void 0, void 0, function () {
                        return __generator(this, function (_a) {
                            switch (_a.label) {
                                case 0:
                                    clearInterval(poll);
                                    if (idleTimer)
                                        clearTimeout(idleTimer);
                                    unwatchDiscord();
                                    _a.label = 1;
                                case 1:
                                    if (!busy) return [3 /*break*/, 3];
                                    return [4 /*yield*/, new Promise(function (r) { return setTimeout(r, 100); })];
                                case 2:
                                    _a.sent();
                                    return [3 /*break*/, 1];
                                case 3: return [4 /*yield*/, (running === null || running === void 0 ? void 0 : running.stop().catch(function () { }))];
                                case 4:
                                    _a.sent();
                                    return [4 /*yield*/, discordClient.destroy()];
                                case 5:
                                    _a.sent();
                                    client.stopClient();
                                    process.exit(0);
                                    return [2 /*return*/];
                            }
                        });
                    }); };
                    process.on("SIGINT", shutdown);
                    process.on("SIGTERM", shutdown);
                    console.log("[bridge] idle; waiting for someone in the Matrix call or Discord channel (matrix: ".concat(matrixOthers(), ", discord: ").concat(discordHumans(), ")"));
                    void evaluate();
                    return [2 /*return*/];
            }
        });
    });
}
main().catch(function (e) {
    console.error(e);
    process.exit(1);
});
