# Deploying the server to DigitalOcean

The [server](server.md) runs as one container on App Platform. GitHub Actions builds its image and pushes it to the account's container registry. Deploying is a separate step. Nothing deploys on a push.

| File | What it is |
| --- | --- |
| `Dockerfile` | The image: Node, the server and what it needs. It runs as `node`, not root. |
| `.github/workflows/server-image.yml` | Builds and tries the image. On `main` it pushes it as `homeship`, tagged with the commit and `latest`. |
| `.do/app.yaml` | The app's spec, with its secrets named but not given. |
| `scripts/check-server.mjs` | Checks a running server from outside. |

App Platform wipes a container's disk whenever it replaces it, so the world is kept in Postgres. A deployment can also have the old server and the new one up at once. Only the one holding a lock in the database has the world. The other answers `/health` and lets nobody in until the first has saved and stopped. Pages reconnect by themselves, and players carry on where they were.

This repository is public. Keep account details such as the registry, the database cluster and its address out of it.

## Setting it up once

1. **Registry.** An account has one registry, and its plan limits how many repositories it holds. Check that there is room for `homeship`:

   ```sh
   doctl registry get
   doctl registry repository list-v2
   ```

2. **Image.** Give this GitHub repository an Actions secret named `DIGITALOCEAN_ACCESS_TOKEN`, a token that can read and write the registry and nothing else. Then run the **Server image** workflow on `main`. If a garbage collection is running, the registry refuses pushes, so run it again afterwards.

3. **Database.** A database and user of their own on an existing Postgres cluster are enough. Do not reuse another application's user, because this server is open to the internet. It uses one connection, or two during a deployment.

   ```sh
   doctl databases db create CLUSTER_ID homeship
   doctl databases user create CLUSTER_ID homeship
   ```

   Then, as `doadmin`, let it make its own schema:

   ```sql
   GRANT CREATE ON DATABASE homeship TO homeship;
   ```

   Connect straight to the cluster, not through a connection pool, which would break the lock.

4. **The app.** Fill in the secrets in a private copy of `.do/app.yaml` outside the repository, set `tag` to the commit, create the app from it and delete the copy.

   | Secret | Value |
   | --- | --- |
   | `HOMESHIP_KEY` | The password for players. Make one with `openssl rand -base64 18`. |
   | `DATABASE_URL` | `postgresql://homeship:PASSWORD@HOST:25060/homeship`, with the password URL-encoded |
   | `DATABASE_CA_CERT` | The cluster's certificate, from `doctl databases get-ca CLUSTER_ID`. Line breaks may be written as `\n`. |

   ```sh
   doctl apps create --spec PRIVATE_COPY
   ```

5. **Database firewall.** Look at the cluster's trusted sources first:

   ```sh
   doctl databases firewalls list CLUSTER_ID
   ```

   If there are some, add the app, and deploy again if the first deployment failed meanwhile:

   ```sh
   doctl databases firewalls append CLUSTER_ID --rule app:APP_ID
   ```

   If there are none, the cluster accepts connections from anywhere. **Do not add the first one without checking**, because that shuts out everything else that uses the cluster.

6. Check it, as below, and give players the address and the password.

## Deploying a commit

Wait for the commit's image. Take the spec of the deployment that is **running now**, change only the image's `tag` to the commit, and apply that. Never apply `.do/app.yaml` as it is, because that clears the secrets. If `.do/app.yaml` has changed, make the same change to the running spec.

A deployment that cannot reach the database or read the world never becomes healthy, so App Platform keeps the old one.

The game's page updates on every push to `main`. When a push changes `protocolVersion` in `src/protocol.ts`, players cannot join until the server is deployed too.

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
- **Players.** `doctl apps console APP_ID server`, then `node server/players.ts`, lists them. To remove some, set `HOMESHIP_REMOVE` to their numbers, such as `p3,p4`, and deploy.
- **Backups.** The cluster's own backups cover the world. The save before the last is in the `before` column of `homeship.world`.
- **Losing the database.** The server stops, App Platform starts it again, and up to a minute of play is lost.
- **Old images** stay in the registry until someone deletes their tags and runs a garbage collection. Keep the one that is running.
