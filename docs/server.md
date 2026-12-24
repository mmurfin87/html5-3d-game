# Running a server

The server keeps one world going for a few friends. It is part of the [multiplayer plan](multiplayer.md).

It needs Node 22.18 or later and has no build step:

```sh
npm ci --omit=dev
HOMESHIP_KEY='a password for your friends' npm run server
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `HOMESHIP_KEY` | none | The password to get in, at least 8 characters. Required. |
| `PORT` | `8080` | The port to listen on. |
| `HOMESHIP_WORLD` | `data/world.json` | Where to keep the world. |
| `HOMESHIP_ALWAYS` | off | Set to `1` to keep the world going with nobody there. |

The world is saved every minute, whenever everyone has left, and when the server is told to stop. The file before that is kept beside it as `.bak`. If the file cannot be read, the server stops instead of starting a new world over it. Delete both files to start again.

## Joining

Open the game, then **Menu → Play with friends**, and enter the server's address, a name and the password. `play.example.com` means `wss://play.example.com`. `localhost:8080` works for a server on the same computer. To run the page from the same computer as well, use `npm run dev`.

- The browser remembers which player it is on each server, so coming back gives the same player. Another browser, or a private window, counts as someone new. That is also how to try two players on one computer.
- The page keeps the password only until its tab closes.
- If the connection drops, the page tries again until it is back.
- The game page updates itself when a new version is published. If it then says that the versions differ, update the server too.

`GET /health` answers `ok`.

Passwords and tokens are sent as they are, so on the internet put the server behind something that adds HTTPS. The published game is served over HTTPS and browsers will only let it connect to a server that is too.
