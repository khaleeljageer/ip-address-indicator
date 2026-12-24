# IP Address Indicator

A GNOME Shell extension that shows your active **WiFi** and **LAN** IP
addresses in the top bar, each labelled, and updated live when the network
changes. **Click the label to copy** the address(es) to the clipboard.

- Reads state directly from **NetworkManager** — no shelled-out commands,
  no polling, no network requests.
- Shows both interfaces at once when both are up:
  `WiFi 192.168.1.42  |  LAN 10.0.0.5`.
- Falls back to `No IP` when nothing has a routable address.

## Supported versions

GNOME Shell 42 and later. GNOME 45 changed the extension module format, so
there are two packages, both built from the same source by `./build.sh`
(needs `zip` and `glib-compile-schemas`):

| GNOME Shell | Package in `dist/` |
| --- | --- |
| 45 – 50 | `ip-address-indicator-45+.shell-extension.zip` |
| 42 – 44 | `ip-address-indicator-42-44.shell-extension.zip` |

Install the one matching your `gnome-shell --version`, then log out and in:

```sh
gnome-extensions install --force dist/<package>
gnome-extensions enable ip-address-indicator@khaleeljageer.github.io
```

The files in the repository root are the GNOME 45+ version. When releasing,
upload both packages to extensions.gnome.org.

## Preferences

Open with `gnome-extensions prefs ip-address-indicator@<namespace>` or from
the Extensions app:

- **Show interface labels** — toggle the `WiFi`/`LAN` prefixes (default on).
- **Include IPv6 addresses** — also show global IPv6; link-local (`fe80::`)
  is always excluded (default off).
- **Group separator** — the text between the WiFi and LAN groups
  (default `  |  `).
- **Interfaces** — a per-interface list of your WiFi/Ethernet devices;
  turn one off to hide its address. New interfaces are shown by default.

Changes apply to the panel immediately.

## License

See `LICENSE`.
