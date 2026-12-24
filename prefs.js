import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import NM from 'gi://NM';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

// Adw.SwitchRow needs GNOME 45 and Adw.EntryRow GNOME 43, so build the
// equivalents from Adw.ActionRow to support GNOME 42.
function createRow(title, subtitle, widget) {
    widget.valign = Gtk.Align.CENTER;
    const row = new Adw.ActionRow({title, activatable_widget: widget});
    if (subtitle)
        row.subtitle = subtitle;
    row.add_suffix(widget);
    return row;
}

export default class IpAddrPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage();
        window.add(page);

        const display = new Adw.PreferencesGroup({title: _('Display')});
        page.add(display);

        const labelsSwitch = new Gtk.Switch();
        display.add(createRow(
            _('Show interface labels'),
            _('Prefix each address with WiFi or LAN'),
            labelsSwitch));
        settings.bind('show-labels', labelsSwitch, 'active',
            Gio.SettingsBindFlags.DEFAULT);

        const ipv6Switch = new Gtk.Switch();
        display.add(createRow(
            _('Include IPv6 addresses'),
            _('Also show global IPv6 (link-local excluded)'),
            ipv6Switch));
        settings.bind('show-ipv6', ipv6Switch, 'active',
            Gio.SettingsBindFlags.DEFAULT);

        const sepEntry = new Gtk.Entry();
        display.add(createRow(_('Group separator'), null, sepEntry));
        settings.bind('separator', sepEntry, 'text',
            Gio.SettingsBindFlags.DEFAULT);

        const ifGroup = new Adw.PreferencesGroup({
            title: _('Interfaces'),
            description: _('Turn an interface off to hide its address from the panel.'),
        });
        page.add(ifGroup);
        this._populateInterfaces(ifGroup, settings);
    }

    _populateInterfaces(group, settings) {
        NM.Client.new_async(null, (_obj, res) => {
            let client;
            try {
                client = NM.Client.new_finish(res);
            } catch (e) {
                group.add(new Adw.ActionRow({
                    title: _('NetworkManager unavailable'),
                }));
                return;
            }

            const kindOf = new Map();
            for (const dev of client.get_devices()) {
                const type = dev.get_device_type();
                if (type === NM.DeviceType.WIFI)
                    kindOf.set(dev.get_iface(), _('WiFi'));
                else if (type === NM.DeviceType.ETHERNET)
                    kindOf.set(dev.get_iface(), _('LAN'));
            }

            const hidden = new Set(settings.get_strv('hidden-interfaces'));
            const names = [...new Set([...kindOf.keys(), ...hidden])].sort();

            if (!names.length) {
                group.add(new Adw.ActionRow({
                    title: _('No WiFi or LAN interfaces found'),
                }));
                return;
            }

            for (const name of names) {
                const toggle = new Gtk.Switch({active: !hidden.has(name)});
                toggle.connect('notify::active', () => {
                    const set = new Set(settings.get_strv('hidden-interfaces'));
                    if (toggle.active)
                        set.delete(name);
                    else
                        set.add(name);
                    settings.set_strv('hidden-interfaces', [...set]);
                });
                group.add(createRow(
                    name,
                    kindOf.get(name) ?? _('not currently connected'),
                    toggle));
            }
        });
    }
}
