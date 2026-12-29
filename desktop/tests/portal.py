"""Optional Linux integration test after staging. Needs python3-dbus and python3-gi."""

import subprocess
import time

import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import Gio, GLib

DESKTOP = "/org/freedesktop/portal/desktop"
REQUEST = "org.freedesktop.portal.Request"


class Request(dbus.service.Object):
    closed = False

    @dbus.service.signal(REQUEST, signature="ua{sv}")
    def Response(self, code, data):
        pass

    @dbus.service.method(REQUEST, in_signature="", out_signature="")
    def Close(self):
        self.closed = True


class Portal(dbus.service.Object):
    @dbus.service.method("org.freedesktop.portal.Screenshot", in_signature="sa{sv}", out_signature="o")
    def PickColor(self, parent, options):
        assert not parent and options["handle_token"]
        path = DESKTOP + "/request/test/" + options["handle_token"]
        self.request = Request(self.connection, path)
        # Emit both signals before returning to test the subscription race.
        self.unrelated.Response(0, {"color": (1., 1., 1.)})
        if self.response == "disconnect":
            self.connection.release_name("org.freedesktop.portal.Desktop")
        elif self.response:
            self.request.Response(*self.response)
        return path


def check(portal, response, status, output):
    portal.response, portal.request = response, None
    env = {"XDG_SESSION_TYPE": "wayland", "DBUS_SESSION_BUS_ADDRESS": private.get_bus_address()}
    with subprocess.Popen(["out/picker"], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as child:
        try:
            deadline = time.monotonic() + 5
            while child.poll() is None and time.monotonic() < deadline:
                GLib.MainContext.default().iteration(False)
                if portal.request and response is None:
                    child.stdin.close()
                time.sleep(.005)
            assert child.poll() == status, (child.poll(), status)
            assert child.stdout.read() == output
            assert portal.request.closed == (response is None)
        finally:
            if child.poll() is None:
                child.kill()


# A private bus with no activation services prevents contact with the real desktop.
if __name__ == "__main__":
    DBusGMainLoop(set_as_default=True)
    private = Gio.TestDBus.new(Gio.TestDBusFlags.NONE)
    private.up()
    try:
        bus = dbus.bus.BusConnection(private.get_bus_address())
        name = dbus.service.BusName("org.freedesktop.portal.Desktop", bus, do_not_queue=True)
        portal = Portal(bus, DESKTOP)
        portal.unrelated = Request(bus, DESKTOP + "/unrelated")
        check(portal, (0, {"color": (0., .5, 1.)}), 0, b"#0080FF\n")
        check(portal, (1, {}), 0, b"")
        check(portal, (2, {}), 1, b"")
        check(portal, (0, {"color": (-1., .5, 2.)}), 1, b"")
        check(portal, (0, {}), 1, b"")
        check(portal, None, 0, b"")
        check(portal, "disconnect", 1, b"")
        print("7 portal cases passed on a private bus")
    finally:
        private.down()
