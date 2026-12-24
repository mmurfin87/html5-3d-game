# Deploying the server to DigitalOcean

The [server](server.md) runs as one container on App Platform, which builds it from `main` and deploys it on every push. If the new one fails to build or start, the old one keeps running.

| File | What it is |
| --- | --- |
| `Dockerfile` | The image: Node, the server and what it needs. It runs as `node`, not root. |
| `.do/app.yaml` | The app's spec, with its secrets named but not given. |
| `scripts/check-server.mjs` | Checks a running server from outside. |

App Platform wipes a container's disk whenever it replaces it, so the world is kept in Postgres. A deployment can also have the old server and the new one up at once. Only the one holding a lock in the database has the world. The other answers `/health` and lets nobody in until the first has saved and stopped. Pages reconnect by themselves, and players carry on where they were.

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
   | `HOMESHIP_KEY` | The password for players. Make one with `openssl rand -base64 18`. |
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

The game's page updates on every push too. When a push changes `protocolVersion` in `src/protocol.ts`, players cannot join until both have finished, and may need to reload.

## Checking it

```sh
node scripts/check-server.mjs https://ADDRESS
```

This needs Node 22.18 or later and no packages. It does not join the world. It uses up its own address's connections, so wait a minute before playing from there.

- The last check fails if visitors can make up their address. Then look at `HOMESHIP_PROXY`.
- The logs should not say that everyone seems to have one address.
- Right after a check, join from another network, such as a phone's. If that is refused as well, the server is seeing one address for everyone.
- Join, walk somewhere, deploy again, and see that the page reconnects with the world as it was.

## Looking after it

- **Keep one instance.** More would only wait.
- **Players.** `doctl apps console APP_ID server`, then `node server/players.ts`, lists them. To remove some, set `HOMESHIP_REMOVE` to their numbers, such as `p3,p4`, in the app's settings.
- **Starting over.** Set `HOMESHIP_START_OVER` to something new, such as today's date. The old world is only in the backups after that.
- **Backups.** The cluster's own backups cover the world. The save before the last is in the `before` column of `homeship.world`.
- **Losing the database.** The server stops, App Platform starts it again, and up to a minute of play is lost.
