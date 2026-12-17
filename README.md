# Massive Bridge

Massive Bridge bridges a discord voice channel to an element call room. Joining either will cause the bot to join both and bridge audio between the two.

Massive Bridge requires the following environment variables to be set:
- `HS_URL`: The full address of the matrix server (i.e. `https://matrix.example.com"`)
- `USER_ID`: User ID of the bot on the Matrix side
- `DEVICE_ID`: The device ID the bridge will use. You can set this to whatever.
- `ACCESS_TOKEN`: The access token for the Matrix bot. You can get this by doing `curl -d '{"type":"m.login.password", "user":"<userId>", "password":"<password>"}' "https://matrix.example.com/_matrix/client/v3/login"`
- `ROOM_ID`: The ID of the room you want to bridge on the Matrix side
- `LK_SERVICE_URL`: The URL of the Livekit service associated with your homeserver (i.e. `https://livekit.example.com`)
- `DISCORD_TOKEN`: Discord Bot token
- `DISCORD_GUILD_ID`: Discord server ID of the voice chat you want to bridge
- `DISCORD_CHANNEL_ID`: Discord channel ID of the voice chat you want to bridge
