# Development-only tools (not part of the OwnHelp application)

Things that helped during development but do not belong in the production repository.

## laptop-lid-ac/

Keeps the laptop awake with the lid closed while it is plugged in (so the Cloudflare Tunnel keeps
serving), and suspends normally on battery.

- `scripts/install_lid_ac.sh` installs `deployment/systemd/ownhelp-lid-ac.conf` into
  `/etc/systemd/logind.conf.d/`. They keep their original repo-relative paths here. Needs sudo.

## Hot-reload dev kit (lives outside the repo)

`~/dev-tools/ownhelp-dev/` (not in this archive) swaps the running gateway and dashboard for
hot-reloading containers on the same ports the tunnel uses, and watch-builds the widget:

    ~/dev-tools/ownhelp-dev/dev.sh up | down | logs

It is a compose override layered on the repo's `compose.yaml`, so nothing in the repository
references it.

## Embedding the widget inside the dashboard for testing

To chat with the widget from the dashboard itself, temporarily add this to
`dashboard/src/app/layout.js` (and never commit it). Use the public chat host, not the admin API
host, because Cloudflare Access blocks anonymous widget requests on the admin host:

```jsx
import Script from "next/script";
// ...inside <body>, after <AuthProvider>...</AuthProvider>:
<Script
    id="dev-support-widget"
    src="https://chat.juancruzdev.com/widget.js"
    data-tenant-id="juan_s_personal_portfolio"
    data-api-url="https://chat.juancruzdev.com"
    strategy="afterInteractive"
/>
```

The tenant's Allowed Widget Origins (Profile page) must include the dashboard origin.
