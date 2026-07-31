import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import NM from 'gi://NM';

import {ExtensionPreferences, gettext as _}
    from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class IpAddrPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage();
        window.add(page);

        const display = new Adw.PreferencesGroup({title: _('Display')});
        page.add(display);

        const labelsRow = new Adw.SwitchRow({
            title: _('Show interface labels'),
            subtitle: _('Prefix each address with WiFi or LAN'),
        });
        display.add(labelsRow);
        settings.bind('show-labels', labelsRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);

        const ipv6Row = new Adw.SwitchRow({
            title: _('Include IPv6 addresses'),
            subtitle: _('Also show global IPv6 (link-local excluded)'),
        });
        display.add(ipv6Row);
        settings.bind('show-ipv6', ipv6Row, 'active',
            Gio.SettingsBindFlags.DEFAULT);

        const sepRow = new Adw.EntryRow({title: _('Group separator')});
        sepRow.set_text(settings.get_string('separator'));
        sepRow.connect('changed', () => {
            settings.set_string('separator', sepRow.get_text());
        });
        settings.connect('changed::separator', () => {
            const value = settings.get_string('separator');
            if (value !== sepRow.get_text())
                sepRow.set_text(value);
        });
        display.add(sepRow);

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
                const row = new Adw.SwitchRow({
                    title: name,
                    subtitle: kindOf.get(name) ?? _('not currently connected'),
                    active: !hidden.has(name),
                });
                row.connect('notify::active', () => {
                    const set = new Set(settings.get_strv('hidden-interfaces'));
                    if (row.active)
                        set.delete(name);
                    else
                        set.add(name);
                    settings.set_strv('hidden-interfaces', [...set]);
                });
                group.add(row);
            }
        });
    }
}
