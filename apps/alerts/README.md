# Alert server

Sends the iPhone app's "Cold enough to make snow" notifications. One Node process with no dependencies: phones register over
HTTPS, and every 15 minutes it asks Open-Meteo for the current wet bulb at each place and sends any alerts through Apple.

- **One alert per cold spell.** The next one needs the wet bulb to rise at least 2°F above the chosen temperature first.
- **Turning alerts on while it is already cold** sends one at the next check, so it is clear that they work. Choosing another temperature or place starts over in the same way.
- **"Now" comes from weather models** updated every 15 minutes, not from a thermometer.
- **Storage** is one SQLite file: push token, rounded place, chosen temperature and unit. A phone is deleted when alerts are turned off, or when Apple says it is gone.

`pnpm --filter alerts test` runs it against stand-ins for Apple and the weather service.

## Setting it up

It has a small Droplet of its own (Ubuntu 24.04, the $4 size) running two containers: this server, and Caddy in front of it for HTTPS.

1. **DNS:** an A record for `alerts.sanderblue.com` (the address built into the app, in `SnowWidgetPlugin.swift`) pointing at the Droplet. Caddy needs it to get the certificate.
2. **Apple push key.** In the Apple Developer account: Certificates, Identifiers & Profiles → Keys → + → Apple Push Notifications service (APNs), for both sandbox and production. The `.p8` file downloads once. Never commit it.
3. **On the Droplet**, as root. The swap file is there because 512 MB is tight for installing Docker. User 1000 is the one the server runs as in its container:
   ```bash
   fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
   apt-get update && apt-get install -y docker.io docker-compose-v2 && install -d -m 700 -o 1000 -g 1000 /etc/snowgun-alerts /var/lib/snowgun-alerts && mkdir -p /opt/snowgun
   ```
4. **From this repository's root on the Mac**, with `<droplet>` as its SSH name. Nothing to build:
   ```bash
   COPYFILE_DISABLE=1 tar c --no-xattrs --exclude node_modules --exclude dist --exclude '.env*' apps/alerts packages/shared | ssh <droplet> 'tar x --no-same-owner -C /opt/snowgun'
   ```
5. **The key:** the file goes at `/etc/snowgun-alerts/apns.p8` (owner 1000, mode 400), and its 10-character ID in `/opt/snowgun/apps/alerts/.env`:
   ```
   APNS_KEY_ID=XXXXXXXXXX
   ```
6. **Start it:**
   ```bash
   docker compose -f /opt/snowgun/apps/alerts/compose.yml up -d
   ```
7. **Check:** `https://alerts.sanderblue.com/health` answers 204, and `docker compose -f /opt/snowgun/apps/alerts/compose.yml logs alerts` shows "listening" and then a "checked" line every 15 minutes. A permission error there means the key or the folders are not owned by user 1000.
8. **Outage emails:** a DigitalOcean Uptime check on that `/health` address. It answers 503 once three checks in a row have had a problem with the weather service or Apple (even a push that keeps failing for one phone), and after a restart until the first check goes through.

To update: repeat step 4, then `docker compose -f /opt/snowgun/apps/alerts/compose.yml up -d --force-recreate`. Registered phones are kept.
