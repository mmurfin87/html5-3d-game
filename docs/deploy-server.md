# Deploying the server to DigitalOcean

App Platform builds the [server](server.md) and the game's page from `main` and deploys them together on every push, so they always match. If either fails to build or start, the old ones keep running.

| Address | What is there |
| --- | --- |
| `/` | The game. It joins the server by itself and asks for no password. |
| `/server` | The server, for the copy of the game on GitHub Pages: enter `ADDRESS/server` and the password there. |

**Anyone who has the address can play**, and can change the ship. To ask for a password again, remove `HOMESHIP_OPEN_PAGES` from the app.

| File | What it is |
| --- | --- |
| `Dockerfile` | The image: Node, the server and what it needs. It runs as `node`, not root. |
| `.do/app.yaml` | The app's spec, with its secrets named but not given. |
| `scripts/check-server.mjs` | Checks a running server from outside. |

App Platform wipes a container's disk whenever it replaces it, so the world is kept in Postgres. A deployment can also have the old server and the new one up at once. Only the one holding a lock in the database has the world. The other answers `/health` and lets nobody in until the first has saved and stopped. Pages reconnect by themselves, and players carry on where they were.

The server's image makes the Florida map as it is built, which adds a minute or two to each deployment. The page is built from the same commit, so the two have the same map. For a moment during a deployment a page may have the old one, and then asks to be reloaded.

This repository is public. Keep account details such as the database cluster and its address out of it.

## Setting it up once

1. **GitHub.** DigitalOcean's GitHub app needs access to this repository. A person allows that in a browser, from App Platform's **Create app** page.

2. **Database.** A database and user of their own on an existing Postgres cluster are enough. Do not reuse another application's user, because this server is open to the internet. It uses one connection, or two during a deployment.

   ```sh
   doctl databases db create CLUSTER_ID homeship
   doctl databases user create CLUSTER_ID homeship
   ```

   Then, as `doadmin`, let it make its own schema:

   ```sql
   GRANT CREATE ON DATABASE homeship TO homeship;
   ```

   Connect straight to the cluster, not through a connection pool, which would break the lock.

3. **The app.** Fill in the secrets in a private copy of `.do/app.yaml` outside the repository, create the app from it and delete the copy.

   | Secret | Value |
   | --- | --- |
   | `HOMESHIP_KEY` | The password for pages other than the app's own |
   | `HOMESHIP_DEV_KEY` | The [developer password](server.md#developer-consoles), for the weather and enemies consoles. Leave it out to have none. |
   | `DATABASE_URL` | `postgresql://homeship:PASSWORD@HOST:25060/homeship`, with the password URL-encoded |
   | `DATABASE_CA_CERT` | The cluster's certificate, from `doctl databases get-ca CLUSTER_ID`. Line breaks may be written as `\n`. |

   ```sh
   doctl apps create --spec PRIVATE_COPY
   ```

4. **Database firewall.** Look at the cluster's trusted sources first:

   ```sh
   doctl databases firewalls list CLUSTER_ID
   ```

   If there are some, add the app, and deploy again if the first deployment failed meanwhile:

   ```sh
   doctl databases firewalls append CLUSTER_ID --rule app:APP_ID
   ```

   If there are none, the cluster accepts connections from anywhere. **Do not add the first one without checking**, because that shuts out everything else that uses the cluster.

5. Check it, as below, and give players the address and the password.

## Changing it

A push to `main` is all it takes, whatever it changes. Players lose touch for a few seconds and reconnect. App Platform does not wait for the tests in GitHub Actions, so run them before pushing.

To deploy again without a push, use `doctl apps create-deployment APP_ID`. To see how it went:

```sh
doctl apps list-deployments APP_ID
doctl apps logs APP_ID server --type build
doctl apps logs APP_ID server --type run
```

A push does not apply changes to `.do/app.yaml`. Take the app's current spec, make the same change to it, and apply that. Never apply `.do/app.yaml` as it is, because that clears the secrets.

The copy on GitHub Pages deploys separately. When a push changes `protocolVersion` in `src/protocol.ts`, players there cannot join until both have finished.

## Checking it

```sh
node scripts/check-server.mjs https://ADDRESS/server
```

This needs Node 22.18 or later and no packages. It does not join the world. It uses up its own address's connections, so wait a minute before playing from there.

- The last check fails if visitors can make up their address. Then look at `HOMESHIP_PROXY`. It also fails from a network that uses a different address for each connection.
- The logs should not say that everyone seems to have one address.
- Right after a check, join from another network, such as a phone's. If that is refused as well, the server is seeing one address for everyone.
- Join, walk somewhere, deploy again, and see that the page reconnects with the world as it was.

## Looking after it

- **Keep one instance.** More would only wait.
- **Players.** `doctl apps console APP_ID server`, then `node server/players.ts`, lists them. To remove some, set `HOMESHIP_REMOVE` to their numbers, such as `p3,p4`, in the app's settings.
- **Starting over.** Set `HOMESHIP_START_OVER` to something new, such as today's date. The old world is only in the backups after that.
- **Dropped connections.** Every deployment restarts the server, so each push to `main` drops everyone for a second or two. Otherwise:
  1. Ask the player for **Menu → Export connection log**. It has times, close codes and the browser's name, but no names of players, passwords or tokens. `lost why="server restarting"`, or a new `server=` time after it, was a restart. `page stuck` means their device was busy, and `page hidden` that they had left the page.
  2. Compare it with `doctl apps logs APP_ID server --type run`, which says why each connection ended, and `doctl apps list-deployments APP_ID`.
- **Backups.** The cluster's own backups cover the world. The save before the last is in the `before` column of `homeship.world`.
- **Losing the database.** The server stops, App Platform starts it again, and up to a minute of play is lost.
