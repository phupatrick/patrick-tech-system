import {createHash, randomBytes, randomUUID} from "node:crypto";
import {fromNodeHeaders} from "better-auth/node";
import {appOrigin, authAvailable, getAuth, googleAvailable, turnstileAvailable} from "../server/auth.js";
import {db, transaction} from "../server/db.js";

const ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const INVITE = /^[A-Za-z0-9_-]{43}$/;
const MEMBER_ROLES = new Set(["editor", "viewer"]);
const RECORD_ID = /^[a-z0-9_-]{1,100}$/i;
const ARRAY_FIELDS = ["channels", "queue", "contents", "products", "runs"];
const MAX_BODY = 4_250_000;
const digest = token => createHash("sha256").update(token).digest("hex");

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(status, message) {
  throw new RequestError(status, message);
}

function id(value) {
  if (typeof value !== "string" || !ID.test(value)) fail(400, "Workspace không hợp lệ.");
  return value;
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function json(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")) {
    fail(415, "Yêu cầu phải là JSON.");
  }
  if (Number(req.headers["content-length"]) > MAX_BODY) fail(413, "Dữ liệu workspace quá lớn.");
  if (object(req.body)) return req.body;
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) fail(413, "Dữ liệu workspace quá lớn.");
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks);
  }
  try {
    const value = JSON.parse(raw);
    if (object(value)) return value;
  } catch {
    // Report a single validation message regardless of transport and parser.
  }
  fail(400, "JSON không hợp lệ.");
}

function validateSnapshot(value) {
  const inner = field => object(field) && typeof field.id === "string" && RECORD_ID.test(field.id);
  const validPosts = object(value?.posts) && Object.entries(value.posts).every(([key, post]) =>
    object(post) && typeof post.channelId === "string" && RECORD_ID.test(post.channelId)
    && typeof post.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(post.date)
    && key === post.channelId + "__" + post.date && Number.isSafeInteger(post.count) && post.count >= 0);
  if (!object(value) || !validPosts || ARRAY_FIELDS.some(key => !Array.isArray(value[key]) ||
      !value[key].every(inner) || new Set(value[key].map(record => record.id)).size !== value[key].length)) {
    fail(400, "Dữ liệu workspace không đúng định dạng.");
  }
  const snapshot = Object.fromEntries([...ARRAY_FIELDS, "posts"].map(key => [key, value[key]]));
  const serialized = JSON.stringify(snapshot);
  if (Buffer.byteLength(serialized) > 2_500_000) fail(413, "Dữ liệu workspace vượt 2,5 MB.");
  return serialized;
}

async function membership(connection, workspace, user, lock = false) {
  const {rows: [member]} = await connection.query(
    "SELECT role FROM ptc_workspace_members WHERE workspace_id = $1 AND user_id = $2"
      + (lock ? " FOR SHARE" : ""), [workspace, user]);
  if (!member) fail(403, "Bạn không có quyền truy cập workspace này.");
  return member.role;
}

async function owner(connection, workspace, user) {
  const role = await membership(connection, workspace, user, true);
  if (role !== "owner") fail(403, "Chỉ chủ workspace được quản lý lời mời và quyền thành viên.");
}

async function listWorkspaces(user) {
  const {rows} = await db().query(
    `SELECT w.id, w.name, m.role FROM ptc_workspaces w
     JOIN ptc_workspace_members m ON m.workspace_id = w.id
     WHERE m.user_id = $1 ORDER BY m.joined_at, w.id`, [user]);
  return rows;
}

async function getState(url, user) {
  const workspace = id(url.searchParams.get("workspace"));
  const version = url.searchParams.get("revision");
  const requested = /^\d{1,9}$/.test(version || "") ? Number(version) : -1;
  const {rows: [row]} = await db().query(
    `SELECT w.id, w.name, m.role, w.revision,
            CASE WHEN w.revision = $3 THEN NULL ELSE w.snapshot END AS snapshot
     FROM ptc_workspaces w JOIN ptc_workspace_members m ON m.workspace_id = w.id
     WHERE w.id = $1 AND m.user_id = $2`, [workspace, user, requested]);
  if (!row) fail(403, "Bạn không có quyền truy cập workspace này.");
  return {...row, unchanged: row.revision === requested};
}

async function saveState(body, user) {
  const workspace = id(body.workspace);
  if (!Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision > 1_000_000_000) {
    fail(400, "Phiên bản workspace không hợp lệ.");
  }
  const snapshot = validateSnapshot(body.snapshot);
  return transaction(async client => {
    if (await membership(client, workspace, user, true) === "viewer") {
      fail(403, "Quyền xem không cho phép sửa dữ liệu.");
    }
    const {rows: [row]} = await client.query(
      `UPDATE ptc_workspaces SET snapshot = $3::jsonb, revision = revision + 1
       WHERE id = $1 AND revision = $2 RETURNING revision`, [workspace, body.revision, snapshot]);
    if (!row) fail(409, "Workspace vừa được cập nhật ở nơi khác. Hãy tải dữ liệu mới nhất.");
    return row;
  });
}

async function createWorkspace(body, user) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) fail(400, "Tên workspace cần từ 1 đến 80 ký tự.");
  return transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [user]);
    const {rows: [limit]} = await client.query(
      "SELECT count(*)::int AS count FROM ptc_workspace_members WHERE user_id = $1 AND role = 'owner'", [user]);
    if (limit.count >= 20) fail(400, "Tài khoản đã đạt giới hạn 20 workspace do mình sở hữu.");
    const workspace = randomUUID();
    await client.query("INSERT INTO ptc_workspaces(id, name) VALUES ($1, $2)", [workspace, name]);
    await client.query(
      "INSERT INTO ptc_workspace_members(workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [workspace, user]);
    return {id: workspace, name, role: "owner"};
  });
}

async function members(url, user) {
  const workspace = id(url.searchParams.get("workspace"));
  return transaction(async client => {
    await owner(client, workspace, user);
    const {rows: people} = await client.query(
      `SELECT m.user_id AS id, u.name, m.role, m.joined_at
       FROM ptc_workspace_members m JOIN "user" u ON u.id = m.user_id
       WHERE m.workspace_id = $1 ORDER BY (m.role = 'owner') DESC, m.joined_at`, [workspace]);
    const {rows: invites} = await client.query(
      `SELECT id, role, expires_at FROM ptc_workspace_invites
       WHERE workspace_id = $1 AND expires_at > now() AND redeemed_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC`, [workspace]);
    return {people, invites};
  });
}

async function invite(body, user) {
  const workspace = id(body.workspace);
  if (!MEMBER_ROLES.has(body.role)) fail(400, "Chọn quyền Chỉnh sửa hoặc Chỉ xem.");
  return transaction(async client => {
    await owner(client, workspace, user);
    await client.query("SELECT id FROM ptc_workspaces WHERE id = $1 FOR UPDATE", [workspace]);
    const {rows: [active]} = await client.query(
      `SELECT count(*)::int AS count FROM ptc_workspace_invites
       WHERE workspace_id = $1 AND expires_at > now() AND redeemed_at IS NULL AND revoked_at IS NULL`, [workspace]);
    if (active.count >= 30) fail(400, "Workspace có 30 lời mời đang hoạt động.");
    const token = randomBytes(32).toString("base64url");
    const {rows: [row]} = await client.query(
      `INSERT INTO ptc_workspace_invites(id, token_digest, workspace_id, role, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '7 days') RETURNING id, role, expires_at`,
      [randomUUID(), digest(token), workspace, body.role]);
    return {...row, token};
  });
}

async function join(body, user) {
  if (typeof body.token !== "string" || !INVITE.test(body.token)) fail(400, "Mã mời không hợp lệ.");
  return transaction(async client => {
    const {rows: [invitation]} = await client.query(
      `SELECT id, workspace_id, role FROM ptc_workspace_invites
       WHERE token_digest = $1 AND expires_at > now() AND redeemed_at IS NULL AND revoked_at IS NULL
       FOR UPDATE`, [digest(body.token)]);
    if (!invitation) fail(410, "Lời mời đã được dùng, hết hạn hoặc bị thu hồi.");
    const {rowCount} = await client.query(
      `INSERT INTO ptc_workspace_members(workspace_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`, [invitation.workspace_id, user, invitation.role]);
    if (rowCount) await client.query("UPDATE ptc_workspace_invites SET redeemed_at = now() WHERE id = $1", [invitation.id]);
    return {workspace: invitation.workspace_id, joined: Boolean(rowCount)};
  });
}

async function changeAccess(action, body, user) {
  const workspace = id(body.workspace);
  return transaction(async client => {
    await owner(client, workspace, user);
    if (action === "revoke-invite") {
      await client.query(
        `UPDATE ptc_workspace_invites SET revoked_at = now() WHERE workspace_id = $1 AND id = $2
         AND redeemed_at IS NULL AND revoked_at IS NULL`, [workspace, id(body.invite)]);
      return {ok: true};
    }
    const member = typeof body.member === "string" ? body.member : "";
    if (!member || member.length > 128 || member === user) fail(400, "Không thể đổi quyền của chủ workspace.");
    const result = action === "remove-member"
      ? await client.query("DELETE FROM ptc_workspace_members WHERE workspace_id = $1 AND user_id = $2 AND role <> 'owner'",
          [workspace, member])
      : await client.query(
          "UPDATE ptc_workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2 AND role <> 'owner'",
          [workspace, member, MEMBER_ROLES.has(body.role) ? body.role : fail(400, "Vai trò không hợp lệ.")]);
    if (!result.rowCount) fail(404, "Không tìm thấy thành viên.");
    return {ok: true};
  });
}

const writes = new Map([
  ["save", saveState], ["create", createWorkspace], ["invite", invite], ["join", join],
  ...["revoke-invite", "remove-member", "member-role"].map(action => [action, (body, user) => changeAccess(action, body, user)]),
]);

function send(res, status, value) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify(value));
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, appOrigin);
    const action = url.searchParams.get("action") || "session";
    if (!authAvailable) return send(res, 503, {available: false, message: "Workspace trực tuyến chưa được cấu hình."});
    if (req.method !== "GET" && req.method !== "POST") fail(405, "Phương thức không hỗ trợ.");
    if (req.method === "POST" && (req.headers.origin !== appOrigin || req.headers["x-ptc-workspace"] !== "1")) {
      fail(403, "Nguồn yêu cầu không hợp lệ.");
    }
    const session = await getAuth().api.getSession({headers: fromNodeHeaders(req.headers)});
    const user = session?.user;
    if (req.method === "GET" && action === "session") {
      return send(res, 200, {available: true, googleAvailable,
        turnstileSiteKey: turnstileAvailable ? process.env.TURNSTILE_SITE_KEY : null,
        user: user ? {id: user.id, name: user.name, email: user.email} : null});
    }
    if (!user) fail(401, "Vui lòng đăng nhập.");
    if (req.method === "GET") {
      if (action === "list") return send(res, 200, {workspaces: await listWorkspaces(user.id)});
      if (action === "state") return send(res, 200, await getState(url, user.id));
      if (action === "members") return send(res, 200, await members(url, user.id));
    }
    if (req.method === "POST" && writes.has(action)) {
      return send(res, 200, await writes.get(action)(await json(req), user.id));
    }
    fail(404, "Yêu cầu không tồn tại.");
  } catch (error) {
    if (error instanceof RequestError) return send(res, error.status, {message: error.message});
    console.error("Workspace request:", error.code || error.name || "Error");
    return send(res, 500, {message: "Không thể kết nối workspace. Hãy thử lại sau."});
  }
}
