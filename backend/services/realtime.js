// In-process hub for real-time order events, delivered over Server-Sent
// Events (SSE). Every connection is authenticated by authenticateToken before
// it reaches this module; the server, never the client, decides which
// channels a connection joins:
//   user:<user_id>  - a customer's own orders only
//   staff           - every confirmed order on the cafeteria board
//
// Events are signals, not the source of truth: clients refetch from the REST
// API after (re)connecting. This hub keeps its connections in memory, so it
// assumes a single API instance (Render's single web service). Running
// several instances needs a shared broker; see docs/realtime-order-events.md.

const HEARTBEAT_MS = 25000;
const MAX_CONNECTIONS_PER_USER = 5;
const RECENT_EVENT_TTL_MS = 10 * 60 * 1000;
const RECENT_EVENT_LIMIT = 2000;

const STREAM_ROLES = new Set(["student", "cafeteria_staff"]);

const connections = new Map();
const recentEventIds = new Map();
let nextConnectionId = 1;
let heartbeatTimer = null;

function channelsFor(user) {
    if (user.role === "cafeteria_staff") {
        return ["staff"];
    }

    return [`user:${user.user_id}`];
}

function canStream(user) {
    return Boolean(user) && Number.isInteger(user.user_id) && STREAM_ROLES.has(user.role);
}

function writeFrame(connection, frame) {
    try {
        connection.res.write(frame);
        return true;
    } catch (error) {
        console.error("Realtime write failed:", error.message);
        closeConnection(connection.id);
        return false;
    }
}

function formatEvent(type, id, data) {
    // JSON.stringify never emits raw newlines, so one data: line is enough.
    return `id: ${id}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

function startHeartbeat() {
    if (heartbeatTimer) return;

    heartbeatTimer = setInterval(() => {
        for (const connection of connections.values()) {
            writeFrame(connection, `: ping ${Date.now()}\n\n`);
        }
    }, HEARTBEAT_MS);

    if (typeof heartbeatTimer.unref === "function") {
        heartbeatTimer.unref();
    }
}

function stopHeartbeatIfIdle() {
    if (connections.size === 0 && heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
    }
}

function closeConnection(id) {
    const connection = connections.get(id);
    if (!connection) return;

    connections.delete(id);
    clearTimeout(connection.expiryTimer);

    try {
        connection.res.end();
    } catch {
        // The socket is already gone.
    }

    stopHeartbeatIfIdle();
}

function countUserConnections(userId) {
    let count = 0;
    for (const connection of connections.values()) {
        if (connection.userId === userId) count += 1;
    }
    return count;
}

// Express handler for GET /api/realtime/orders. Runs after authenticateToken.
function openStream(req, res) {
    const user = req.user;

    if (!canStream(user)) {
        return res.status(403).json({ message: "Live order updates are not available for this account." });
    }

    if (countUserConnections(user.user_id) >= MAX_CONNECTIONS_PER_USER) {
        return res.status(429).json({ message: "Too many live connections. Close another tab and try again." });
    }

    res.status(200);
    res.set({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();

    const id = nextConnectionId++;
    const connection = {
        id,
        res,
        userId: user.user_id,
        role: user.role,
        channels: new Set(channelsFor(user)),
        expiryTimer: null,
    };

    // Close the stream when the JWT expires so an expired session cannot keep
    // listening. The client reconnects and is rejected with 401.
    if (Number.isInteger(req.tokenExpiresAt)) {
        const msLeft = req.tokenExpiresAt * 1000 - Date.now();
        connection.expiryTimer = setTimeout(() => closeConnection(id), Math.max(0, Math.min(msLeft, 2147483647)));
    }

    connections.set(id, connection);
    startHeartbeat();

    writeFrame(connection, "retry: 5000\n\n");
    writeFrame(connection, formatEvent("ready", `ready:${id}`, {
        role: user.role,
        connected_at: new Date().toISOString(),
    }));

    req.on("close", () => closeConnection(id));
}

function rememberEvent(eventId) {
    const now = Date.now();

    for (const [key, at] of recentEventIds) {
        if (now - at <= RECENT_EVENT_TTL_MS && recentEventIds.size <= RECENT_EVENT_LIMIT) break;
        recentEventIds.delete(key);
    }

    if (recentEventIds.has(eventId)) {
        return false;
    }

    recentEventIds.set(eventId, now);
    return true;
}

// Sends one event to every connection on a channel. eventId must identify the
// persisted change (not the request), so a retried request that re-announces
// the same change is dropped here instead of notifying twice.
function publish(channel, type, eventId, data) {
    const key = `${channel}|${eventId}`;

    if (!rememberEvent(key)) {
        return 0;
    }

    const frame = formatEvent(type, eventId, data);
    let delivered = 0;

    for (const connection of connections.values()) {
        if (connection.channels.has(channel) && writeFrame(connection, frame)) {
            delivered += 1;
        }
    }

    return delivered;
}

function connectionCount() {
    return connections.size;
}

function closeAll() {
    for (const id of [...connections.keys()]) {
        closeConnection(id);
    }
    recentEventIds.clear();
}

module.exports = {
    openStream,
    publish,
    canStream,
    channelsFor,
    connectionCount,
    closeAll,
};
