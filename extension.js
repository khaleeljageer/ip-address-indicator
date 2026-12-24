// IP Address Indicator — GNOME Shell extension
//
// Shows active WiFi/LAN IP addresses in the top bar, reading state
// directly from NetworkManager. Fully event-driven: no subprocess, no
// periodic polling. Click the label to copy the address(es).

import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Clutter from 'gi://Clutter';
import NM from 'gi://NM';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// NM.Device.disconnect() takes the network device offline and shadows
// GObject's signal disconnect(), so call the GObject one explicitly.
function disconnectSignal(obj, id) {
    GObject.Object.prototype.disconnect.call(obj, id);
}

const IpIndicator = GObject.registerClass(
class IpIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'IP Address Indicator', true);
        this._ips = [];
        this._text = 'No IP';
        this._feedbackId = 0;

        this._label = new St.Label({
            text: '\u2026',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'ip-indicator-label',
        });
        this.add_child(this._label);

        this.connect('button-press-event', this._onClick.bind(this));
    }

    // Called by the extension whenever the display should change.
    setState(text, ips) {
        this._text = text;
        this._ips = ips;
        if (!this._feedbackId)
            this._label.text = this._text;
    }

    _onClick() {
        if (this._ips.length) {
            St.Clipboard.get_default().set_text(
                St.ClipboardType.CLIPBOARD, this._ips.join('\n'));
            this._flash('\u2713 Copied');
        } else {
            this._flash('No IP');
        }
        return Clutter.EVENT_STOP;
    }

    _flash(message) {
        this._label.text = message;
        if (this._feedbackId)
            GLib.Source.remove(this._feedbackId);
        this._feedbackId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 900, () => {
            this._feedbackId = 0;
            this._label.text = this._text;
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._feedbackId) {
            GLib.Source.remove(this._feedbackId);
            this._feedbackId = 0;
        }
        super.destroy();
    }
});

export default class IpAddrExtension extends Extension {
    enable() {
        this._nm = null;
        this._clientSignals = [];
        this._deviceSignals = new Map(); // NM.Device -> [handlerId, ...]
        this._refreshId = 0;
        this._cancellable = new Gio.Cancellable();

        this._settings = this.getSettings();
        this._settingsSignal =
            this._settings.connect('changed', () => this._scheduleRefresh());

        this._indicator = new IpIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator, 0, 'right');

        NM.Client.new_async(this._cancellable, (_obj, res) => {
            if (!this._indicator)
                return; // disabled before init finished

            let client;
            try {
                client = NM.Client.new_finish(res);
            } catch (e) {
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.error(e, 'IP Indicator: NM client init failed');
                return;
            }

            this._nm = client;
            for (const sig of ['device-added', 'device-removed']) {
                this._clientSignals.push(
                    this._nm.connect(sig, this._onDevicesChanged.bind(this)));
            }
            for (const dev of this._nm.get_devices())
                this._wireDevice(dev);

            this._scheduleRefresh();
        });
    }

    disable() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._refreshId) {
            GLib.Source.remove(this._refreshId);
            this._refreshId = 0;
        }
        if (this._settings) {
            if (this._settingsSignal)
                this._settings.disconnect(this._settingsSignal);
            this._settingsSignal = 0;
            this._settings = null;
        }
        if (this._nm) {
            for (const [dev, ids] of this._deviceSignals) {
                for (const id of ids)
                    disconnectSignal(dev, id);
            }
            for (const id of this._clientSignals)
                this._nm.disconnect(id);
            this._nm = null;
        }
        this._deviceSignals?.clear();
        this._deviceSignals = null;
        this._clientSignals = null;

        this._indicator?.destroy();
        this._indicator = null;
    }

    _onDevicesChanged() {
        if (!this._nm)
            return;
        const current = new Set(this._nm.get_devices());
        for (const dev of [...this._deviceSignals.keys()]) {
            if (!current.has(dev)) {
                for (const id of this._deviceSignals.get(dev))
                    disconnectSignal(dev, id);
                this._deviceSignals.delete(dev);
            }
        }
        for (const dev of current) {
            if (!this._deviceSignals.has(dev))
                this._wireDevice(dev);
        }
        this._scheduleRefresh();
    }

    _wireDevice(dev) {
        const type = dev.get_device_type();
        if (type !== NM.DeviceType.WIFI && type !== NM.DeviceType.ETHERNET)
            return;
        const relay = this._scheduleRefresh.bind(this);
        const ids = [
            dev.connect('state-changed', relay),
            dev.connect('notify::ip4-config', relay),
            dev.connect('notify::ip6-config', relay),
        ];
        this._deviceSignals.set(dev, ids);
    }

    // Coalesce bursts of signals into a single refresh.
    _scheduleRefresh() {
        if (this._refreshId)
            return;
        this._refreshId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._refreshId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _addresses(cfg, isV6) {
        const out = [];
        if (!cfg)
            return out;
        for (const addr of cfg.get_addresses()) {
            const ip = addr.get_address();
            if (!ip)
                continue;
            if (isV6 && ip.toLowerCase().startsWith('fe80'))
                continue; // link-local
            out.push(ip);
        }
        return out;
    }

    _refresh() {
        if (!this._indicator)
            return;

        const showLabels = this._settings?.get_boolean('show-labels') ?? true;
        const showIpv6 = this._settings?.get_boolean('show-ipv6') ?? false;
        const separator = this._settings?.get_string('separator') ?? '  |  ';
        const hidden = new Set(this._settings?.get_strv('hidden-interfaces') ?? []);

        const wifi = [];
        const lan = [];
        if (this._nm) {
            for (const dev of this._nm.get_devices()) {
                const type = dev.get_device_type();
                if (type !== NM.DeviceType.WIFI && type !== NM.DeviceType.ETHERNET)
                    continue;
                if (dev.get_state() !== NM.DeviceState.ACTIVATED)
                    continue;
                if (hidden.has(dev.get_iface()))
                    continue;
                const bucket = type === NM.DeviceType.WIFI ? wifi : lan;
                for (const ip of this._addresses(dev.get_ip4_config(), false))
                    bucket.push(ip);
                if (showIpv6) {
                    for (const ip of this._addresses(dev.get_ip6_config(), true))
                        bucket.push(ip);
                }
            }
        }

        const ips = [...wifi, ...lan];
        const groups = [];
        if (wifi.length)
            groups.push((showLabels ? 'WiFi ' : '') + wifi.join(', '));
        if (lan.length)
            groups.push((showLabels ? 'LAN ' : '') + lan.join(', '));
        const text = groups.length ? groups.join(separator) : 'No IP';

        this._indicator.setState(text, ips);
    }
}
