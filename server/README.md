# Shared walks

The optional relay lets up to six players see one another in a walk. It keeps only the latest pose of each connected player in memory. Anyone with access to the endpoint can join a room. Movement is self-reported and suitable for visual presence alone. Keep objectives, rewards and saves local.

## Run locally

The default game is single player. From the game directory, run `npm ci` and `npm run dev -- --mode shared --host 127.0.0.1` for this private prototype. The Vite plugin attaches `/walk` to that same listener. For a built browser bundle, run `npm run build -- --mode shared` then `npm run preview -- --mode shared --host 127.0.0.1`. The optional build goes to `checks/shared-dist/`. Both modes use the current site origin. A plain HTTP GET to `/walk` should return 426. A 200 response containing the title page usually means the server started before the plugin was installed.

Run `node tests/rooms-relay.mjs` for the loopback suite. Allow about 22 seconds. It covers room boundaries, reloads, timeouts, message validation, slow readers, the standalone process and both [Vite server hooks](https://vite.dev/guide/api-plugin.html#configureserver). The suite uses temporary ports and leaves the running game alone.

For a separate local process, run `npm run rooms`. It binds to `127.0.0.1:8790` and only handles the walk endpoint. Set `WALK_PORT` to choose another port. The game continues to use the site’s own origin. Place a proxy on that origin if using the standalone process. Vite supplies its own relay, so running both for local testing creates two unrelated pools.

## Client contract

Wait for the player's explicit choice to join before calling [`new WebSocket('/walk')`](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/WebSocket). No query parameters or subprotocols. Send the first pose on open, up to 15 updates per second while moving and one per second while standing still or paused in the foreground. Close on exit, menu, page hide or when the document becomes hidden. Clear remote figures on close. If the connection fails, let the player continue the local game.

Send a text frame containing exactly one JSON array of 13 finite numbers in this order.

```text
[x,y,z,yaw,speed,turn,phase,vy,pose,age,area,signal,u]
```

| Field | Inclusive bounds | Meaning |
| --- | --- | --- |
| x, z | −512 to 512 | Simulation coordinates |
| y | −32 to 128 | Height |
| yaw | −2π to 2π | Wrapped radians |
| speed | 0 to 1 | Normalized travel speed |
| turn | −1 to 1 | Normalized turn |
| phase | Integer 0 to 11 | Grounded, gather, rise, reach, hang, pull, slip, fall, land, splash, paddle, climb |
| vy | −40 to 40 | Vertical velocity |
| pose | Integer 0 to 9 | Rest, meow, purr, pounce, nap, roll, groom, stretch, sit, loaf |
| age | 0 to 3600 | Elapsed action seconds, clamped for a long rest |
| area | Integer 0 to 6 | Zero outdoors, otherwise the doorway index plus one |
| signal | Integer 0 to 65535 | Client gesture signal |
| u | 0 to 1 | Progress through the current phase |

The first response assigns a temporary room-local slot, for example `{"you":2,"players":[]}`. Each complete snapshot then has this shape.

```json
{"you":2,"players":[[0,10,0,28,3.14,0,0,0,0,0,0.4,0,0,0],[2,11,0,28,0,0.5,0,0,0,0,0,0,0,0]]}
```

Each row starts with the server-assigned slot 0–5 followed by the 13 movement values. Rows appear in slot order after the first valid pose. The list includes the sender. Ignore your own row and hide players who are in another area. Remove slots that disappear. A reused slot is absent for at least one scheduled snapshot so the client can discard the previous interpolation state. A skipped snapshot on a slow connection can hide that gap, so reset interpolation for implausible jumps as well.

The relay picks a random room with space, opening a new room only when all current rooms are full. Reconnecting may assign another room or slot. There are no room codes, persistent identifiers or cross-process matches. Empty rooms are discarded. Each process has a limit of 240 open sockets.

## Limits and privacy

- Each immediate TCP address can open 12 sockets by default. Further handshakes return HTTP 429 until a connection closes. Set `WALK_MAX_PER_ADDRESS` on the standalone process or pass `maxPerAddress` to `attachRooms` to choose a limit from 1 to 240.
- Incoming text is limited to 512 bytes, 16 fragments and 64 buffered chunks. Compression is disabled. Each socket has a burst allowance of 24 frames, replenished at 24 per second, including control frames. Send the first valid pose within three seconds. After that, only valid movement refreshes the 15-second presence timeout.
- The relay pings every five seconds. A missing reply by the next ping ends the connection. The browser responds automatically. See the [ws heartbeat example](https://github.com/websockets/ws#how-to-detect-and-close-broken-connections).
- Above a 16 KiB send backlog, a socket skips snapshots. Two seconds of sustained backlog closes it with 1013. Invalid state, excess messages and idle senders close with 1008. Oversized frames close with 1009. At capacity the handshake returns HTTP 503.
- The application has no account, chat, analytics, access log, database or recovery history. It does not read cookies or use IP addresses to identify players. The network layer and any proxy still receive ordinary connection metadata. All players in one room receive each other’s game coordinates, including the area number. Never send names, location data from the device or tokens.
- Browser handshakes require an exact origin and matching Host. Direct requests must identify the local listener by its address or loopback localhost. [Origin checks](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html#origin-header-validation) limit cross-site browser requests. Other programs can supply their own headers. Treat remote movement as untrusted.

## Future reverse proxy

Serve the browser files from `dist/` and run the relay separately, with the Node package manifest, lockfile, `server/` and `npm ci --omit=dev`. Keep the relay on loopback. Set `WALK_ORIGIN` to the exact public HTTPS origin, such as `https://game.example`, without a path or trailing slash. Route only `/walk` to the process. Preserve Host including a nonstandard port, Origin and the [WebSocket upgrade headers](https://nginx.org/en/docs/http/websocket.html). Forwarded headers are ignored for origin checks.

Disable access logging and request tracing on that route. Strip cookies and authorization headers at the proxy. Enforce per-client connection limits there. All players behind one proxy address share the relay's address limit, so size it for their combined traffic. The relay ignores forwarded addresses and drops each counter when its last socket closes. Review upstream hosting logs before making any privacy claims. One process gives every player access to the same room pool. Restarting it ends every current walk.

The server uses [ws](https://github.com/websockets/ws) 8.23.4 under the [MIT license](licenses.txt). The release audit checks that notice and rejects the Node package in browser bundles.
