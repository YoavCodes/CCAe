// Wayland. Ask the desktop to select one color, never an entire screenshot.
#include <gio/gio.h>
#include <glib-unix.h>
#include <stdio.h>
#include <unistd.h>

#define PORTAL "org.freedesktop.portal.Desktop"
#define DESKTOP "/org/freedesktop/portal/desktop"
#define REQUEST "org.freedesktop.portal.Request"

typedef struct {
    GMainLoop *loop;
    const char *path;
    int status;
    gboolean complete;
} Selection;

static void response(GDBusConnection *connection, const char *sender, const char *path,
                     const char *interface, const char *signal, GVariant *args, gpointer data) {
    (void)connection; (void)sender; (void)interface; (void)signal;
    Selection *selection = data;
    if (g_strcmp0(path, selection->path) != 0) return;
    selection->complete = TRUE;
    g_main_loop_quit(selection->loop);
    if (!g_variant_is_of_type(args, G_VARIANT_TYPE("(ua{sv})"))) return;

    guint32 code;
    g_autoptr(GVariant) results = NULL;
    g_variant_get(args, "(u@a{sv})", &code, &results);
    if (code == 1) { // Cancelled by user
        selection->status = 0;
        return;
    }
    double r, g, b;
    if (code || !g_variant_lookup(results, "color", "(ddd)", &r, &g, &b)) return;
    if (!(0 <= r && r <= 1 && 0 <= g && g <= 1 && 0 <= b && b <= 1)) return;
    printf("#%02X%02X%02X\n", (unsigned)(r * 255 + .5), (unsigned)(g * 255 + .5),
           (unsigned)(b * 255 + .5));
    selection->status = 0;
}

static void portal_gone(GDBusConnection *connection, const char *name, gpointer data) {
    (void)connection; (void)name;
    Selection *selection = data;
    selection->complete = TRUE;
    g_main_loop_quit(selection->loop);
}

static gboolean parent_closed(gint fd, GIOCondition condition, gpointer data) {
    (void)fd; (void)condition;
    Selection *selection = data;
    selection->status = 0;
    g_main_loop_quit(selection->loop);
    return G_SOURCE_CONTINUE;
}

int pick_portal(void) {
    g_autoptr(GError) error = NULL;
    g_autoptr(GDBusConnection) bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &error);
    if (!bus) {
        g_printerr("Unable to connect to session bus: %s\n", error->message);
        return 1;
    }

    g_autoptr(GMainLoop) loop = g_main_loop_new(NULL, FALSE);
    Selection selection = {.loop = loop, .status = 1};
    // Subscribe first to catch a fast reply. This single-use helper dispatches
    // signals only after the method returns and matches the actual request path.
    guint subscription = g_dbus_connection_signal_subscribe(
        bus, PORTAL, REQUEST, "Response", NULL, NULL, G_DBUS_SIGNAL_FLAGS_NONE,
        response, &selection, NULL);

    g_autofree char *token = g_uuid_string_random();
    g_strdelimit(token, "-", '_');
    GVariantBuilder options;
    g_variant_builder_init(&options, G_VARIANT_TYPE_VARDICT);
    g_variant_builder_add(&options, "{sv}", "handle_token", g_variant_new_string(token));
    g_autoptr(GVariant) handle = g_dbus_connection_call_sync(
        bus, PORTAL, DESKTOP, "org.freedesktop.portal.Screenshot", "PickColor",
        g_variant_new("(sa{sv})", "", &options), G_VARIANT_TYPE("(o)"),
        G_DBUS_CALL_FLAGS_NONE, 10000, NULL, &error);
    if (!handle) {
        g_printerr("Portal PickColor unavailable: %s\n", error->message);
    } else {
        g_variant_get(handle, "(&o)", &selection.path);
        guint parent = g_unix_fd_add(STDIN_FILENO, G_IO_IN | G_IO_HUP | G_IO_ERR,
                                     parent_closed, &selection);
        // The service could exit or restart mid-request without sending a signal.
        guint watch = g_bus_watch_name_on_connection(
            bus, PORTAL, G_BUS_NAME_WATCHER_FLAGS_NONE, NULL, portal_gone, &selection, NULL);
        g_main_loop_run(loop);
        g_bus_unwatch_name(watch);
        g_source_remove(parent);
        if (!selection.complete) {
            g_autoptr(GVariant) closed = g_dbus_connection_call_sync(
                bus, PORTAL, selection.path, REQUEST, "Close", NULL, NULL,
                G_DBUS_CALL_FLAGS_NO_AUTO_START, 1000, NULL, NULL);
        }
    }
    g_dbus_connection_signal_unsubscribe(bus, subscription);
    return selection.status;
}
