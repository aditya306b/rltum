// Daily REST calls. Runs in the main process so the API key never reaches the page's network layer.
const DAILY = "https://api.daily.co/v1";
const ROOM_LIFETIME_SECS = 3600; // room and tokens expire after one hour

async function post(key, path, body) {
  let res;
  try {
    res = await fetch(`${DAILY}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(`network error: ${e.message}`);
  }
  const val = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Daily said ${res.status}: ${JSON.stringify(val)}`);
  return val;
}

/** Private room (max 2 people, 1 hour) + an owner token for the host and a normal token for the controller. */
async function createRoom(apiKey) {
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new Error("Enter your Daily API key first");
  const key = apiKey.trim();
  const exp = Math.floor(Date.now() / 1000) + ROOM_LIFETIME_SECS;
  const room = await post(key, "/rooms", {
    privacy: "private",
    properties: { exp, max_participants: 2, enable_screenshare: true },
  });
  if (!room.name || !room.url) throw new Error("no room name/url in reply");
  const token = async (isOwner) => {
    const r = await post(key, "/meeting-tokens", { properties: { room_name: room.name, is_owner: isOwner, exp } });
    if (!r.token) throw new Error("no token in reply");
    return r.token;
  };
  return { url: room.url, host_token: await token(true), controller_token: await token(false) };
}

module.exports = { createRoom };
