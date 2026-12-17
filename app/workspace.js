"use strict";

window.initWorkspacePanel = function initWorkspacePanel(ui) {
  const $ = id => document.getElementById(id);
  const dialog = $("workspaceDialog");
  const canonical = "https://patrick-tech-system.vercel.app/";
  const roleNames = {owner: "Chủ workspace", editor: "Chỉnh sửa", viewer: "Chỉ xem"};
  const invitation = new URLSearchParams(location.hash.slice(1)).get("join");
  let user = null;
  let selected = null;
  let workspaces = [];
  let saving = false;
  let refreshing = false;
  let switching = false;
  let authMode = "login";
  let config = null;
  let previousSnapshot = null;
  let draft = null;
  let challenge = null;
  let bootTask = null;

  function notice(message, error = false) {
    $("wsNotice").textContent = message;
    $("wsNotice").dataset.error = String(error);
  }

  async function request(path, payload) {
    const captcha = payload?.captchaToken;
    const body = captcha ? Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "captchaToken")) : payload;
    const res = await fetch(path, {
      cache: "no-store",
      credentials: "same-origin",
      ...(payload === undefined ? {} : {
        method: "POST", headers: {"Content-Type": "application/json", "X-PTC-Workspace": "1",
          ...(captcha ? {"X-Captcha-Response": captcha} : {})},
        body: JSON.stringify(body),
      }),
    });
    let data;
    try { data = await res.json(); } catch { data = {}; }
    if (!res.ok) throw Object.assign(new Error(data.message || "Không kết nối được dịch vụ tài khoản."), {status: res.status});
    return data;
  }

  function api(action, payload, params = {}) {
    return request("/api/workspace?" + new URLSearchParams({action, ...params}), payload);
  }

  function auth(path, payload) {
    return request("/api/auth/" + path, payload);
  }

  function setMode(mode) {
    authMode = mode;
    const signup = mode === "signup";
    $("wsNameRow").hidden = !signup;
    $("wsDisplayName").required = signup;
    $("wsPassword").autocomplete = signup ? "new-password" : "current-password";
    $("wsPassword").minLength = signup ? 12 : 1;
    $("wsAuthSubmit").textContent = signup ? "Tạo tài khoản" : "Đăng nhập";
    $("wsModeSwitch").textContent = signup ? "Tôi đã có tài khoản" : "Tạo tài khoản";
    if (window.turnstile && challenge !== null) window.turnstile.reset(challenge);
  }

  function render() {
    $("workspaceBtn").textContent = selected ? selected.name : user ? "Workspace" : "Đăng nhập";
    $("wsOffline").hidden = !config || config.available !== false;
    $("wsAuth").hidden = Boolean(user) || config?.available !== true;
    $("wsOnline").hidden = !user;
    $("wsGoogle").disabled = !config?.googleAvailable;
    $("wsGoogleHint").hidden = config?.googleAvailable !== false;
    $("wsEmailDisplay").textContent = user ? user.email : "";
    $("wsShared").hidden = !selected;
    $("wsOwner").hidden = selected?.role !== "owner";
    $("wsDraftDownload").hidden = !draft;
    $("wsImportLocal").disabled = selected?.role !== "owner" || selected.revision > 0 || saving || switching;
    $("wsJoinHint").hidden = !invitation;
    $("wsRemoteLink").href = canonical + (invitation ? "#join=" + encodeURIComponent(invitation) : "");
    $("wsSelect").replaceChildren(new Option("Chưa chọn workspace", ""),
      ...workspaces.map(ws => new Option(ws.name + " · " + roleNames[ws.role], ws.id)));
    $("wsSelect").value = selected?.id || "";
    $("wsSelect").disabled = saving || switching;
  }

  async function loadChallenge() {
    if (!config?.turnstileSiteKey || challenge !== null || !dialog.open || $("wsAuth").hidden) return;
    if (!window.turnstile) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = resolve;
        script.onerror = () => reject(new Error("Chưa tải được Cloudflare Turnstile."));
        document.head.append(script);
      });
    }
    if (challenge !== null) return;
    challenge = window.turnstile.render("#wsTurnstile", {sitekey: config.turnstileSiteKey, theme: "auto", action: "account"});
  }

  function applyRow(row) {
    selected = {id: row.id, name: row.name, role: row.role, revision: row.revision};
    if (!row.unchanged) previousSnapshot = row.snapshot;
    ui.apply(previousSnapshot, selected);
    render();
  }

  async function choose(workspace) {
    if (saving || switching) return;
    if (workspace === selected?.id) return;
    switching = true;
    render();
    try {
      const row = workspace ? await api("state", undefined, {workspace}) : null;
      await ui.beforeSwitch();
      if (row) {
        sessionStorage.setItem("ptc_workspace_id", row.id);
        applyRow(row);
        if (row.role === "owner" && dialog.open) await renderMembers();
      } else {
        selected = previousSnapshot = null;
        sessionStorage.removeItem("ptc_workspace_id");
        ui.apply(null, null);
      }
    } finally {
      switching = false;
      render();
    }
  }

  async function sync() {
    if (!selected || saving || refreshing || switching || document.hidden) return;
    const current = selected;
    refreshing = true;
    try {
      const row = await api("state", undefined, {workspace: current.id, revision: String(current.revision)});
      if (saving || selected !== current) return;
      if (row.role !== current.role && row.role === "viewer") await ui.beforeSwitch();
      if (!row.unchanged || row.role !== current.role) applyRow(row);
    } catch (error) {
      if (selected !== current) return;
      if (error.status === 403 || error.status === 401) {
        await choose("");
        if (error.status === 401) user = null;
        await refreshList();
        notice(error.message, true);
        ui.message(error.message);
      }
    } finally {
      refreshing = false;
    }
  }

  async function refreshList() {
    workspaces = user ? (await api("list")).workspaces : [];
    render();
  }

  async function join(token) {
    const joined = await api("join", {token: token.trim()});
    await refreshList();
    await choose(joined.workspace);
    if (invitation) history.replaceState(null, "", location.pathname + "#overview");
    notice(joined.joined ? "Đã tham gia workspace." : "Bạn đã là thành viên của workspace này.");
  }

  async function bootstrap() {
    try {
      config = await api("session");
      user = config.user;
      if (user) {
        await refreshList();
        const previous = sessionStorage.getItem("ptc_workspace_id");
        if (invitation) {
          try { await join(invitation); }
          catch (error) { notice(error.message, true); }
        } else if (previous && workspaces.some(ws => ws.id === previous)) {
          await choose(previous);
        } else if (workspaces.length === 1) {
          await choose(workspaces[0].id);
        }
      }
    } catch (error) {
      config = {available: false};
      if (error.status !== 404 && error.status !== 503 && location.hostname !== "phupatrick.github.io") {
        notice(error.message, true);
      }
    }
    render();
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function memberButton(label, action) {
    const button = element("button", label);
    button.className = "btn sm";
    button.type = "button";
    button.onclick = () => run(action);
    return button;
  }

  async function renderMembers() {
    const ws = selected;
    if (ws?.role !== "owner") return;
    const {people, invites} = await api("members", undefined, {workspace: ws.id});
    if (selected?.id !== ws.id) return;
    const personRows = people.map(person => {
      const row = element("li");
      row.append(element("strong", person.name));
      if (person.role === "owner") {
        row.append(element("span", roleNames.owner));
      } else {
        const roles = element("select");
        roles.setAttribute("aria-label", "Quyền của " + person.name);
        roles.append(new Option(roleNames.editor, "editor"), new Option(roleNames.viewer, "viewer"));
        roles.value = person.role;
        roles.onchange = () => run(async () => {
          try {
            await api("member-role", {workspace: ws.id, member: person.id, role: roles.value});
          } catch (error) {
            roles.value = person.role;
            throw error;
          }
          await renderMembers();
          notice("Đã cập nhật quyền thành viên.");
        });
        row.append(roles, memberButton("Thu hồi quyền", async () => {
          if (!confirm("Thu hồi quyền truy cập của " + person.name + "?")) return;
          await api("remove-member", {workspace: ws.id, member: person.id});
          await renderMembers();
          notice("Đã thu hồi quyền.");
        }));
      }
      return row;
    });
    $("wsMemberList").replaceChildren(...personRows);
    $("wsInviteList").replaceChildren(...invites.map(invite => {
      const row = element("li");
      const date = new Date(invite.expires_at).toLocaleDateString("vi-VN");
      row.append(element("span", roleNames[invite.role] + " · hết hạn " + date),
        memberButton("Hủy lời mời", async () => {
          await api("revoke-invite", {workspace: ws.id, invite: invite.id});
          await renderMembers();
          notice("Đã hủy lời mời.");
        }));
      return row;
    }));
    $("wsInviteList").hidden = !invites.length;
  }

  function run(fn, button) {
    if (button) button.disabled = true;
    return Promise.resolve().then(fn).catch(error => notice(error.message, true))
      .finally(() => { if (button) button.disabled = false; });
  }

  function submit(id, fn) {
    $(id).onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      run(() => fn(form), form.querySelector('button[type="submit"]'));
    };
  }

  $("workspaceBtn").onclick = () => run(async () => {
    if (!dialog.open) dialog.showModal();
    await bootTask;
    if (selected?.role === "owner") await renderMembers();
    await loadChallenge();
  });
  $("wsClose").onclick = () => dialog.close();
  $("wsModeSwitch").onclick = () => setMode(authMode === "signup" ? "login" : "signup");
  submit("wsAuthForm", async form => {
    const fields = new FormData(form);
    const challengeResponse = challenge === null ? "" : window.turnstile.getResponse(challenge);
    if (config?.turnstileSiteKey && !challengeResponse) throw new Error("Hoàn tất xác minh Cloudflare trước.");
    const payload = {email: fields.get("email").trim(), password: fields.get("password"),
      ...(authMode === "signup" ? {name: fields.get("name").trim()} : {}),
      ...(challengeResponse ? {captchaToken: challengeResponse} : {}),
    };
    try {
      await auth(authMode === "signup" ? "sign-up/email" : "sign-in/email", payload);
      form.reset();
      await bootstrap();
      if (!invitation) notice("Đã đăng nhập. Chọn hoặc tạo một workspace để chia sẻ dữ liệu.");
    } finally {
      if (challenge !== null) window.turnstile.reset(challenge);
    }
  });
  $("wsGoogle").onclick = () => run(async () => {
    const callbackURL = location.origin + "/" + (invitation ? "#join=" + encodeURIComponent(invitation) : "#workspace");
    const result = await auth("sign-in/social", {provider: "google", callbackURL, disableRedirect: true});
    const target = new URL(result.url);
    if (target.origin !== "https://accounts.google.com") throw new Error("URL đăng nhập Google không hợp lệ.");
    location.assign(target);
  }, $("wsGoogle"));
  $("wsLogout").onclick = () => run(async () => {
    if (saving) throw new Error("Chờ lưu xong trước khi đăng xuất.");
    await auth("sign-out", {});
    await choose("");
    user = null;
    await refreshList();
    setMode("login");
    await loadChallenge();
    notice("Đã đăng xuất.");
  });
  $("wsSelect").onchange = event => run(async () => {
    await choose(event.target.value);
    $("wsInviteOutput").hidden = true;
    notice("");
  });
  submit("wsCreateForm", async form => {
    const created = await api("create", {name: new FormData(form).get("workspaceName")});
    form.reset();
    await refreshList();
    await choose(created.id);
    notice("Đã tạo workspace mới.");
  });
  submit("wsJoinForm", async form => {
    const input = new FormData(form).get("token").trim();
    let token = input;
    if (input.startsWith("https://")) token = new URLSearchParams(new URL(input).hash.slice(1)).get("join") || "";
    await join(token);
    form.reset();
  });
  submit("wsInviteForm", async form => {
    const result = await api("invite", {workspace: selected.id, role: new FormData(form).get("role")});
    $("wsInviteLink").value = canonical + "#join=" + result.token;
    $("wsInviteOutput").hidden = false;
    await renderMembers();
    notice("Đã tạo liên kết mời dùng một lần, có hiệu lực 7 ngày.");
  });
  $("wsCopyInvite").onclick = () => run(async () => {
    await navigator.clipboard.writeText($("wsInviteLink").value);
    notice("Đã sao chép liên kết mời.");
  });
  $("wsImportLocal").onclick = () => run(() => {
    const snapshot = ui.localSnapshot();
    if (!snapshot) return notice("Trình duyệt này chưa có dữ liệu đã lưu.", true);
    if (confirm("Sao chép dữ liệu đang lưu trên thiết bị vào workspace này? Thành viên có quyền truy cập sẽ xem được dữ liệu.")) save(snapshot);
  });
  $("wsDraftDownload").onclick = () => {
    if (!draft) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({version: 1, ...draft}, null, 2)], {type: "application/json"}));
    const link = element("a");
    link.download = "patrick-tech-chua-luu.json";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function save(snapshot) {
    if (saving || switching || !selected || selected.role === "viewer") {
      ui.message(selected?.role === "viewer" ? "Quyền Chỉ xem không cho phép thay đổi." : "Đang lưu dữ liệu, chờ một chút rồi thử lại.");
      return false;
    }
    const ws = selected;
    saving = true;
    ui.preview(snapshot);
    render();
    notice("Đang lưu vào workspace…");
    api("save", {workspace: ws.id, revision: ws.revision, snapshot})
      .then(result => {
        previousSnapshot = snapshot;
        selected = {...ws, revision: result.revision};
        ui.apply(snapshot, selected);
        notice("Đã lưu vào workspace.");
      })
      .catch(async error => {
        draft = snapshot;
        ui.apply(previousSnapshot, ws);
        saving = false;
        await sync();
        const message = error.message + " Bản chưa lưu có thể tải ở mục Workspace.";
        notice(message, true);
        ui.message(message);
      })
      .finally(() => { saving = false; render(); });
    return true;
  }

  bootTask = bootstrap();
  if (invitation || location.hash === "#workspace") {
    dialog.showModal();
    bootTask.then(() => run(loadChallenge));
  }
  setInterval(sync, 15_000);
  window.addEventListener("focus", sync);
  return {active: () => Boolean(selected), save};
};
