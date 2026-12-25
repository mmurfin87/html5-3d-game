# Running a server

The server keeps one world going for a few friends. It is part of the [multiplayer plan](multiplayer.md). To put it online, see [deploying the server](deploy-server.md).

It needs Node 22.18 or later. The world is on the Florida map, which is made once from its source in this repository and takes about a minute:

```sh
npm ci --omit=dev
npm run map
HOMESHIP_KEY='a long password for your friends' npm run server
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `HOMESHIP_KEY` | none | The password to get in, at least 8 characters. Required. A long random one keeps strangers out best, for example from `openssl rand -base64 18`. |
| `HOMESHIP_DEV_KEY` | none | The password for the weather and enemies consoles and unlimited power, at least 8 characters. Without it, nobody can use them here. It may be the same as `HOMESHIP_KEY`, and then everyone who has that password can use them. |
| `PORT` | `8080` | The port to listen on. |
| `HOMESHIP_WORLD` | `data/world.json` | Where to keep the world. |
| `HOMESHIP_MAP` | `florida` | The map the world is on: `florida`, or `highway` for the endless straight road, which needs no map files. |
| `HOMESHIP_MAPS` | `public` | The folder with the map's files in `maps`, as `npm run map` and the game's build leave them. |
| `HOMESHIP_OPEN_PAGES` | none | Web pages that need no password, such as `https://play.example.com`. Anyone who knows the address can then play, and programs can claim to be that page. |
| `DATABASE_URL` | none | Keep the world in this Postgres database instead of a file, for places whose disk does not last. |
| `DATABASE_CA_CERT` | none | The certificate that proves the database is the right one, if it is not signed by a public authority. |
| `HOMESHIP_REMOVE` | none | Players to remove when the server starts, such as `p3,p4`. |
| `HOMESHIP_START_OVER` | none | Start a new world, once for each new value, such as today's date. Everyone counts as new. |
| `HOMESHIP_ALWAYS` | off | Set to `1` to keep the world going with nobody there. |
| `HOMESHIP_PROXY` | off | Set this when the server is behind a proxy that adds HTTPS, so that it can tell visitors apart. It is the name of the header with the visitor's address, or `1` for the last address in `X-Forwarded-For`. The proxy must set it itself. Leave this off otherwise, or visitors can make up an address. |
| `HOMESHIP_PAGES` | the published game | The web pages that may connect, such as `https://play.example.com`, separated by commas. Pages on the same computer always may. |

The world is saved every minute, whenever everyone has left, and when the server is told to stop. The file before that is kept beside it as `.bak`. If the file cannot be read, the server stops instead of starting a new world over it. Delete both files to start again, or use `HOMESHIP_START_OVER`.

## The map

A new world starts where a game alone does: northbound on Florida's Turnpike near St. Cloud, on the autopilot's trip towards Tampa. The server loads the roads, bridges, hills and buildings around the truck, and around anyone who walks far from it, as it goes (`src/mapWindow.ts`). Nothing is drawn there. A building is first only its walls, fitted to the walking grid a few each tick, which is all a vehicle meets. Its door, windows and stairs are worked out when someone on foot comes near, by the same rules a page draws them with.

- The page and the server each make the map from the same source, and must have the same version of it. A page that has another says so and asks to be reloaded.
- A page that asked for a different map changes to the server's by itself.
- The server plans the truck's route. Each browser is sent the line to draw and the turns to come, not the roads to search.
- A world that was kept on one map and is started on the other moves there. Everyone and everything aboard comes along, the truck stands at the start of the new map, and whoever was out on foot is back in the cab.
- The homeship is taller than most bridges allow, and stops at the first low one, as it does in a game alone. Choose another way at the map table, or build it lower.

## Joining

Open the game, then **Menu → Play with friends**, and enter the server's address, a name and the password. `play.example.com` means `wss://play.example.com`. `localhost:8080` works for a server on the same computer. To run the page from the same computer as well, use `npm run dev`.

- A page built with `VITE_SERVER_PATH` set, such as `/server`, belongs to the server at that path on its own address. It asks only for a name, once, and then joins by itself. List it in `HOMESHIP_OPEN_PAGES`.
- The browser remembers which player it is on each server, so coming back gives the same player. Another browser, or a private window, counts as someone new. That is also how to try two players on one computer.
- The page keeps the password only until its tab closes.
- If the connection drops, the page tries again until it is back.
- The game page updates itself when a new version is published. If it then says that the versions differ, update the server too.

## Developer consoles

A new world has enemies on, with only zombies in groups of 7. The weather console, the enemies console and **Infinite power** change the world for everyone, so a server keeps them for whoever knows `HOMESHIP_DEV_KEY`.

- In the game, open **Menu**, enter it under **Developer password** and choose **Unlock consoles**. The consoles then appear in the menu, and **F8** opens the weather console.
- The page keeps the password until its tab closes, and gives it again by itself whenever it reconnects.
- Everything the consoles do is a command the server checks (`src/developer.ts`), so a page that only pretends to be unlocked can do nothing.
- Everyone sees the result. The server keeps which kinds of enemy come and how many, along with the weather. Broken instruments, unlimited power and the climate's pace last until the server restarts, and the pace also goes back to 1× once no developer is connected.
- The map's developer mode, which drags the truck somewhere else, still works only in a game alone.

## Removing players

A world holds 50 players, and each keeps their place for good. To see them, and to give up the places of some:

```sh
npm run players
npm run players remove p3 p4
```

Stop the server before removing anyone, or start it again with `HOMESHIP_REMOVE`. They count as someone new if they come back.

## What holds off strangers

These limits are in `server/gate.ts` and `server/host.ts`:

- **Connections:** each address can make 30 at once, then one every two seconds.
- **Waiting to join:** a connection has five seconds to give the password. There is room for 8 from one address and 200 in all. When it is full, the one that has waited longest goes.
- **Wrong passwords:** each address gets ten, then one a minute. Until then, it cannot join at all.
- **Wrong developer passwords:** each address gets five, then one a minute. Until then even the right one is refused.
- **New players:** eight at once, then one every ten minutes. Anyone who has played before can always come back.
- **Commands:** 300 a second each, and long ones count as several. New layouts take turns and never use more than a twentieth of the server's time.

`test/attacks.mjs` tries to get past them. Nothing here stops a flood big enough to fill the network connection.

`GET /health` answers `ok`.

Passwords and tokens are sent as they are, so on the internet put the server behind something that adds HTTPS. The published game is served over HTTPS and browsers will only let it connect to a server that is too.
