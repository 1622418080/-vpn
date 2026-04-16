const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const sessions = new Map();

ensureDataFile();
const server = http.createServer(handleRequest);

server.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});

async function handleRequest(req, res) {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  if (reqUrl.pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, reqUrl);
    } catch (error) {
      const statusCode = error.statusCode || 500;
      sendJson(res, statusCode, {
        error: statusCode >= 500 ? "服务器内部错误" : error.message,
        detail: statusCode >= 500 ? error.message : undefined
      });
    }
    return;
  }

  serveStatic(reqUrl.pathname, res);
}

async function handleApi(req, res, reqUrl) {
  const db = readDb();
  const method = req.method.toUpperCase();
  const pathname = reqUrl.pathname;
  const auth = getAuthContext(req, db);

  if (pathname === "/api/bootstrap" && method === "GET") {
    return sendJson(res, 200, makeBootstrap(db, auth.user));
  }

  if (pathname === "/api/auth/register" && method === "POST") {
    const body = await readBody(req);
    validateRequired(body, ["name", "email", "password"]);
    assertEmailAvailable(db, body.email);

    const user = {
      id: makeId("u"),
      name: String(body.name).trim(),
      email: normalizeEmail(body.email),
      passwordHash: hashPassword(body.password),
      role: "user",
      status: "active",
      balance: 36,
      createdAt: nowIso(),
      profile: {
        phone: "",
        company: "",
        bio: "欢迎加入流量光会员中心。"
      }
    };
    db.users.push(user);

    const invite = {
      id: makeId("inv"),
      userId: user.id,
      code: randomCode(8),
      invitedCount: 0,
      reward: 0,
      clicks: 0
    };
    db.invites.push(invite);

    db.transactions.unshift({
      id: makeId("txn"),
      userId: user.id,
      type: "bonus",
      amount: 36,
      note: "新用户欢迎余额",
      createdAt: nowIso()
    });
    pushAuditLog(db, {
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "auth.register",
      targetType: "user",
      targetId: user.id,
      detail: `新用户 ${user.email} 完成注册`
    });

    writeDb(db);
    const token = createSession(user.id);
    return sendJson(res, 201, { token, user: sanitizeUser(user), invite });
  }

  if (pathname === "/api/auth/login" && method === "POST") {
    const body = await readBody(req);
    const user = db.users.find((item) => item.email === normalizeEmail(body.email));
    if (!user || user.passwordHash !== hashPassword(body.password || "")) {
      return sendJson(res, 401, { error: "邮箱或密码错误" });
    }
    if (user.status !== "active") {
      return sendJson(res, 403, { error: "账号已被停用" });
    }
    const token = createSession(user.id);
    pushAuditLog(db, {
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "auth.login",
      targetType: "session",
      targetId: token.slice(0, 8),
      detail: `${user.email} 登录系统`
    });
    writeDb(db);
    return sendJson(res, 200, { token, user: sanitizeUser(user) });
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    if (auth.token) {
      sessions.delete(auth.token);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/auth/me" && method === "GET") {
    requireAuth(auth.user);
    return sendJson(res, 200, makeMePayload(db, auth.user));
  }

  if (pathname === "/api/plans" && method === "GET") {
    return sendJson(res, 200, db.plans.filter((item) => item.active));
  }

  if (pathname === "/api/coupons" && method === "GET") {
    return sendJson(res, 200, db.coupons.filter((item) => item.active));
  }

  if (pathname === "/api/announcements" && method === "GET") {
    return sendJson(res, 200, db.announcements);
  }

  if (pathname === "/api/articles" && method === "GET") {
    const query = (reqUrl.searchParams.get("q") || "").trim().toLowerCase();
    const category = (reqUrl.searchParams.get("category") || "").trim();
    const items = db.articles.filter((article) => {
      const matchQuery = !query ||
        [article.title, article.excerpt, article.content].join(" ").toLowerCase().includes(query);
      const matchCategory = !category || article.category === category;
      return matchQuery && matchCategory;
    });
    return sendJson(res, 200, items);
  }

  if (pathname === "/api/status" && method === "GET") {
    return sendJson(res, 200, {
      nodes: db.nodes,
      generatedAt: nowIso()
    });
  }

  if (pathname === "/api/dashboard" && method === "GET") {
    requireAuth(auth.user);
    return sendJson(res, 200, makeDashboardPayload(db, auth.user));
  }

  if (pathname === "/api/notifications" && method === "GET") {
    requireAuth(auth.user);
    return sendJson(res, 200, db.notifications
      .filter((item) => item.userId === auth.user.id)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
  }

  if (pathname === "/api/notifications/read" && method === "POST") {
    requireAuth(auth.user);
    db.notifications.forEach((item) => {
      if (item.userId === auth.user.id) {
        item.read = true;
      }
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "notification.read_all",
      targetType: "notification",
      targetId: auth.user.id,
      detail: `${auth.user.email} 标记全部通知为已读`
    });
    writeDb(db);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/profile" && method === "GET") {
    requireAuth(auth.user);
    return sendJson(res, 200, {
      user: sanitizeUser(auth.user),
      invite: findInvite(db, auth.user.id)
    });
  }

  if (pathname === "/api/profile" && method === "PATCH") {
    requireAuth(auth.user);
    const body = await readBody(req);
    auth.user.name = body.name ? String(body.name).trim() : auth.user.name;
    auth.user.profile.phone = body.phone !== undefined ? String(body.phone) : auth.user.profile.phone;
    auth.user.profile.company = body.company !== undefined ? String(body.company) : auth.user.profile.company;
    auth.user.profile.bio = body.bio !== undefined ? String(body.bio) : auth.user.profile.bio;
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "profile.update",
      targetType: "user",
      targetId: auth.user.id,
      detail: `${auth.user.email} 更新个人资料`
    });
    writeDb(db);
    return sendJson(res, 200, { user: sanitizeUser(auth.user) });
  }

  if (pathname === "/api/subscriptions" && method === "GET") {
    requireAuth(auth.user);
    const items = db.subscriptions
      .filter((item) => item.userId === auth.user.id)
      .map((item) => enrichSubscription(item, db));
    return sendJson(res, 200, items);
  }

  if (pathname === "/api/orders" && method === "GET") {
    requireAuth(auth.user);
    const items = isAdmin(auth.user)
      ? db.orders.map((order) => enrichOrder(order, db))
      : db.orders.filter((order) => order.userId === auth.user.id).map((order) => enrichOrder(order, db));
    return sendJson(res, 200, items);
  }

  if (pathname === "/api/orders" && method === "POST") {
    requireAuth(auth.user);
    const body = await readBody(req);
    const plan = findPlan(db, body.planId);
    const coupon = body.couponCode ? findValidCoupon(db, body.couponCode, plan.price) : null;
    const originalAmount = Number(plan.price);
    const discountAmount = coupon ? computeCouponDiscount(coupon, originalAmount) : 0;
    const order = {
      id: makeId("ord"),
      userId: auth.user.id,
      planId: plan.id,
      originalAmount,
      discountAmount,
      amount: Math.max(0, originalAmount - discountAmount),
      status: "pending",
      createdAt: nowIso(),
      channel: "manual",
      couponCode: coupon ? coupon.code : ""
    };
    db.orders.unshift(order);
    db.notifications.unshift({
      id: makeId("ntf"),
      userId: auth.user.id,
      title: "新订单已创建",
      content: `订单 ${order.id} 已创建，待支付金额 ${order.amount} 元。`,
      level: "info",
      read: false,
      createdAt: nowIso()
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "order.create",
      targetType: "order",
      targetId: order.id,
      detail: `${auth.user.email} 创建订单，金额 ${order.amount} 元`
    });
    writeDb(db);
    return sendJson(res, 201, enrichOrder(order, db));
  }

  if (pathname.startsWith("/api/orders/") && pathname.endsWith("/pay") && method === "POST") {
    requireAuth(auth.user);
    const order = findOrder(db, pathname.split("/")[3]);
    if (order.userId !== auth.user.id && !isAdmin(auth.user)) {
      throw createError(403, "无权处理该订单");
    }
    if (order.status === "paid") {
      return sendJson(res, 200, enrichOrder(order, db));
    }
    order.status = "paid";
    order.paidAt = nowIso();
    const plan = findPlan(db, order.planId);
    const owner = findUser(db, order.userId);
    if (owner.balance < Number(order.amount)) {
      throw createError(400, "余额不足，无法完成支付");
    }
    owner.balance -= Number(order.amount);
    db.subscriptions.unshift({
      id: makeId("sub"),
      userId: order.userId,
      planId: plan.id,
      status: "active",
      startedAt: nowIso(),
      expiresAt: addDays(30),
      trafficTotalGb: plan.trafficGb,
      trafficUsedGb: Math.max(6, Math.round(plan.trafficGb * 0.18))
    });
    db.transactions.unshift({
      id: makeId("txn"),
      userId: order.userId,
      type: "expense",
      amount: -Number(order.amount),
      note: `支付订单 ${order.id}`,
      createdAt: nowIso()
    });
    db.notifications.unshift({
      id: makeId("ntf"),
      userId: order.userId,
      title: "订单支付成功",
      content: `${plan.name} 已开通，金额 ${order.amount} 元${order.couponCode ? `，优惠码 ${order.couponCode} 已生效` : ""}。`,
      level: "success",
      read: false,
      createdAt: nowIso()
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "order.pay",
      targetType: "order",
      targetId: order.id,
      detail: `订单 ${order.id} 支付成功，金额 ${order.amount} 元`
    });
    writeDb(db);
    return sendJson(res, 200, enrichOrder(order, db));
  }

  if (pathname === "/api/wallet" && method === "GET") {
    requireAuth(auth.user);
    const items = db.transactions.filter((item) => item.userId === auth.user.id);
    return sendJson(res, 200, {
      balance: auth.user.balance,
      transactions: items
    });
  }

  if (pathname === "/api/wallet/topup" && method === "POST") {
    requireAuth(auth.user);
    const body = await readBody(req);
    const amount = Math.max(0, Number(body.amount || 0));
    if (!amount) {
      throw createError(400, "充值金额无效");
    }
    auth.user.balance += amount;
    db.transactions.unshift({
      id: makeId("txn"),
      userId: auth.user.id,
      type: "topup",
      amount,
      note: "模拟充值",
      createdAt: nowIso()
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "wallet.topup",
      targetType: "wallet",
      targetId: auth.user.id,
      detail: `${auth.user.email} 充值 ${amount} 元`
    });
    writeDb(db);
    return sendJson(res, 200, {
      balance: auth.user.balance
    });
  }

  if (pathname === "/api/referrals" && method === "GET") {
    requireAuth(auth.user);
    return sendJson(res, 200, {
      invite: findInvite(db, auth.user.id),
      leaderboard: db.invites
        .map((item) => ({
          code: item.code,
          reward: item.reward,
          invitedCount: item.invitedCount
        }))
        .sort((a, b) => b.reward - a.reward)
        .slice(0, 5)
    });
  }

  if (pathname === "/api/tickets" && method === "GET") {
    requireAuth(auth.user);
    const items = isAdmin(auth.user)
      ? db.tickets.map((item) => enrichTicket(item, db))
      : db.tickets.filter((item) => item.userId === auth.user.id).map((item) => enrichTicket(item, db));
    return sendJson(res, 200, items);
  }

  if (pathname === "/api/tickets" && method === "POST") {
    requireAuth(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["subject", "content"]);
    const ticket = {
      id: makeId("tic"),
      userId: auth.user.id,
      subject: String(body.subject).trim(),
      priority: body.priority || "normal",
      status: "open",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      messages: [
        {
          id: makeId("msg"),
          author: auth.user.name,
          role: auth.user.role,
          content: String(body.content).trim(),
          createdAt: nowIso()
        }
      ]
    };
    db.tickets.unshift(ticket);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "ticket.create",
      targetType: "ticket",
      targetId: ticket.id,
      detail: `${auth.user.email} 创建工单 ${ticket.subject}`
    });
    writeDb(db);
    return sendJson(res, 201, enrichTicket(ticket, db));
  }

  if (pathname.startsWith("/api/tickets/") && pathname.endsWith("/reply") && method === "POST") {
    requireAuth(auth.user);
    const ticket = findTicket(db, pathname.split("/")[3]);
    if (ticket.userId !== auth.user.id && !isAdmin(auth.user)) {
      throw createError(403, "无权操作该工单");
    }
    const body = await readBody(req);
    if (!body.content) {
      throw createError(400, "回复内容不能为空");
    }
    ticket.messages.push({
      id: makeId("msg"),
      author: auth.user.name,
      role: auth.user.role,
      content: String(body.content).trim(),
      createdAt: nowIso()
    });
    ticket.updatedAt = nowIso();
    if (body.status) {
      ticket.status = body.status;
    }
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "ticket.reply",
      targetType: "ticket",
      targetId: ticket.id,
      detail: `${auth.user.email} 回复工单 ${ticket.id}`
    });
    writeDb(db);
    return sendJson(res, 200, enrichTicket(ticket, db));
  }

  if (pathname === "/api/admin/summary" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, makeAdminSummary(db));
  }

  if (pathname === "/api/admin/audit-logs" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, db.auditLogs
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 80));
  }

  if (pathname === "/api/admin/users" && method === "GET") {
    requireAdmin(auth.user);
    const q = (reqUrl.searchParams.get("q") || "").trim().toLowerCase();
    const items = db.users
      .filter((item) => !q || [item.name, item.email, item.role].join(" ").toLowerCase().includes(q))
      .map((item) => sanitizeUser(item));
    return sendJson(res, 200, items);
  }

  if (pathname.startsWith("/api/admin/users/") && method === "PATCH") {
    requireAdmin(auth.user);
    const user = findUser(db, pathname.split("/")[4]);
    const body = await readBody(req);
    if (body.role) user.role = body.role;
    if (body.status) user.status = body.status;
    if (body.balanceDelta !== undefined) {
      const delta = Number(body.balanceDelta);
      user.balance += delta;
      db.transactions.unshift({
        id: makeId("txn"),
        userId: user.id,
        type: "adjustment",
        amount: delta,
        note: "管理员余额调整",
        createdAt: nowIso()
      });
    }
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.user.update",
      targetType: "user",
      targetId: user.id,
      detail: `管理员调整用户 ${user.email}，角色 ${user.role}，状态 ${user.status}`
    });
    writeDb(db);
    return sendJson(res, 200, sanitizeUser(user));
  }

  if (pathname === "/api/admin/plans" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, db.plans);
  }

  if (pathname === "/api/admin/coupons" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, db.coupons);
  }

  if (pathname === "/api/admin/coupons" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["code", "type", "value"]);
    const code = String(body.code).trim().toUpperCase();
    if (db.coupons.some((item) => item.code === code)) {
      throw createError(409, "优惠码已存在");
    }
    const coupon = {
      id: makeId("cpn"),
      code,
      type: String(body.type),
      value: Number(body.value),
      minAmount: Number(body.minAmount || 0),
      active: body.active !== false,
      description: String(body.description || "")
    };
    db.coupons.unshift(coupon);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.coupon.create",
      targetType: "coupon",
      targetId: coupon.id,
      detail: `创建优惠券 ${coupon.code}`
    });
    writeDb(db);
    return sendJson(res, 201, coupon);
  }

  if (pathname.startsWith("/api/admin/coupons/") && method === "PATCH") {
    requireAdmin(auth.user);
    const coupon = findCouponById(db, pathname.split("/")[4]);
    const body = await readBody(req);
    coupon.type = body.type !== undefined ? String(body.type) : coupon.type;
    coupon.value = body.value !== undefined ? Number(body.value) : coupon.value;
    coupon.minAmount = body.minAmount !== undefined ? Number(body.minAmount) : coupon.minAmount;
    coupon.active = body.active !== undefined ? Boolean(body.active) : coupon.active;
    coupon.description = body.description !== undefined ? String(body.description) : coupon.description;
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.coupon.update",
      targetType: "coupon",
      targetId: coupon.id,
      detail: `更新优惠券 ${coupon.code}`
    });
    writeDb(db);
    return sendJson(res, 200, coupon);
  }

  if (pathname === "/api/admin/nodes" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, db.nodes);
  }

  if (pathname === "/api/admin/nodes" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["name", "region", "latencyMs", "load", "status"]);
    const node = {
      id: makeId("node"),
      name: String(body.name).trim(),
      region: String(body.region).trim(),
      latencyMs: Number(body.latencyMs),
      load: Number(body.load),
      status: String(body.status)
    };
    db.nodes.unshift(node);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.node.create",
      targetType: "node",
      targetId: node.id,
      detail: `新增节点 ${node.name}`
    });
    writeDb(db);
    return sendJson(res, 201, node);
  }

  if (pathname.startsWith("/api/admin/nodes/") && method === "PATCH") {
    requireAdmin(auth.user);
    const node = findNode(db, pathname.split("/")[4]);
    const body = await readBody(req);
    node.name = body.name !== undefined ? String(body.name) : node.name;
    node.region = body.region !== undefined ? String(body.region) : node.region;
    node.latencyMs = body.latencyMs !== undefined ? Number(body.latencyMs) : node.latencyMs;
    node.load = body.load !== undefined ? Number(body.load) : node.load;
    node.status = body.status !== undefined ? String(body.status) : node.status;
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.node.update",
      targetType: "node",
      targetId: node.id,
      detail: `更新节点 ${node.name}`
    });
    writeDb(db);
    return sendJson(res, 200, node);
  }

  if (pathname === "/api/admin/plans" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["name", "price", "period"]);
    const plan = {
      id: makeId("plan"),
      name: String(body.name).trim(),
      price: Number(body.price),
      period: String(body.period),
      badge: String(body.badge || ""),
      description: String(body.description || ""),
      features: Array.isArray(body.features) ? body.features : [],
      active: body.active !== false,
      trafficGb: Number(body.trafficGb || 100),
      speed: String(body.speed || "500 Mbps")
    };
    db.plans.unshift(plan);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.plan.create",
      targetType: "plan",
      targetId: plan.id,
      detail: `创建套餐 ${plan.name}`
    });
    writeDb(db);
    return sendJson(res, 201, plan);
  }

  if (pathname.startsWith("/api/admin/plans/") && method === "PATCH") {
    requireAdmin(auth.user);
    const plan = findPlanAny(db, pathname.split("/")[4]);
    const body = await readBody(req);
    Object.assign(plan, {
      name: body.name !== undefined ? String(body.name) : plan.name,
      price: body.price !== undefined ? Number(body.price) : plan.price,
      period: body.period !== undefined ? String(body.period) : plan.period,
      badge: body.badge !== undefined ? String(body.badge) : plan.badge,
      description: body.description !== undefined ? String(body.description) : plan.description,
      features: Array.isArray(body.features) ? body.features : plan.features,
      active: body.active !== undefined ? Boolean(body.active) : plan.active,
      trafficGb: body.trafficGb !== undefined ? Number(body.trafficGb) : plan.trafficGb,
      speed: body.speed !== undefined ? String(body.speed) : plan.speed
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.plan.update",
      targetType: "plan",
      targetId: plan.id,
      detail: `更新套餐 ${plan.name}`
    });
    writeDb(db);
    return sendJson(res, 200, plan);
  }

  if (pathname === "/api/admin/announcements" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["title", "content"]);
    const item = {
      id: makeId("ann"),
      title: String(body.title).trim(),
      content: String(body.content).trim(),
      level: String(body.level || "info"),
      createdAt: nowIso()
    };
    db.announcements.unshift(item);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.announcement.create",
      targetType: "announcement",
      targetId: item.id,
      detail: `发布公告 ${item.title}`
    });
    writeDb(db);
    return sendJson(res, 201, item);
  }

  if (pathname === "/api/admin/articles" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["title", "category", "excerpt", "content"]);
    const item = {
      id: makeId("art"),
      title: String(body.title).trim(),
      category: String(body.category).trim(),
      excerpt: String(body.excerpt).trim(),
      content: String(body.content).trim(),
      createdAt: nowIso()
    };
    db.articles.unshift(item);
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.article.create",
      targetType: "article",
      targetId: item.id,
      detail: `创建文章 ${item.title}`
    });
    writeDb(db);
    return sendJson(res, 201, item);
  }

  if (pathname === "/api/admin/broadcast" && method === "POST") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    validateRequired(body, ["title", "content"]);
    const activeUsers = db.users.filter((item) => item.status === "active");
    activeUsers.forEach((user) => {
      db.notifications.unshift({
        id: makeId("ntf"),
        userId: user.id,
        title: String(body.title).trim(),
        content: String(body.content).trim(),
        level: String(body.level || "info"),
        read: false,
        createdAt: nowIso()
      });
    });
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.broadcast.create",
      targetType: "notification",
      targetId: "broadcast",
      detail: `群发消息给 ${activeUsers.length} 个用户`
    });
    writeDb(db);
    return sendJson(res, 201, { sent: activeUsers.length });
  }

  if (pathname === "/api/admin/settings" && method === "GET") {
    requireAdmin(auth.user);
    return sendJson(res, 200, db.settings);
  }

  if (pathname === "/api/admin/settings" && method === "PATCH") {
    requireAdmin(auth.user);
    const body = await readBody(req);
    db.settings = {
      ...db.settings,
      siteName: body.siteName !== undefined ? String(body.siteName) : db.settings.siteName,
      tagline: body.tagline !== undefined ? String(body.tagline) : db.settings.tagline,
      heroTitle: body.heroTitle !== undefined ? String(body.heroTitle) : db.settings.heroTitle,
      heroSubtitle: body.heroSubtitle !== undefined ? String(body.heroSubtitle) : db.settings.heroSubtitle,
      supportEmail: body.supportEmail !== undefined ? String(body.supportEmail) : db.settings.supportEmail
    };
    pushAuditLog(db, {
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "admin.settings.update",
      targetType: "settings",
      targetId: "site",
      detail: "更新站点设置"
    });
    writeDb(db);
    return sendJson(res, 200, db.settings);
  }

  return sendJson(res, 404, { error: "接口不存在" });
}

function serveStatic(pathname, res) {
  let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    return sendText(res, 403, "Forbidden");
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, "index.html");
  }
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": contentTypes[ext] || "text/plain; charset=utf-8" });
  fs.createReadStream(filePath).pipe(res);
}

function makeBootstrap(db, user) {
  return {
    settings: db.settings,
    plans: db.plans.filter((item) => item.active),
    announcements: db.announcements.slice(0, 6),
    articles: db.articles.slice(0, 6),
    nodes: db.nodes,
    stats: {
      activeUsers: db.users.filter((item) => item.status === "active").length,
      plans: db.plans.filter((item) => item.active).length,
      paidOrders: db.orders.filter((item) => item.status === "paid").length,
      openTickets: db.tickets.filter((item) => item.status !== "closed").length,
      activeCoupons: db.coupons.filter((item) => item.active).length,
      auditLogs: db.auditLogs.length
    },
    user: user ? sanitizeUser(user) : null
  };
}

function makeMePayload(db, user) {
  return {
    user: sanitizeUser(user),
    invite: findInvite(db, user.id),
    subscription: db.subscriptions
      .filter((item) => item.userId === user.id)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map((item) => enrichSubscription(item, db))[0] || null
  };
}

function makeDashboardPayload(db, user) {
  const orders = db.orders.filter((item) => item.userId === user.id).map((item) => enrichOrder(item, db));
  const transactions = db.transactions.filter((item) => item.userId === user.id);
  const tickets = db.tickets.filter((item) => item.userId === user.id).map((item) => enrichTicket(item, db));
  const subscriptions = db.subscriptions.filter((item) => item.userId === user.id).map((item) => enrichSubscription(item, db));
  const invite = findInvite(db, user.id);
  const notifications = db.notifications
    .filter((item) => item.userId === user.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const currentSubscription = subscriptions.find((item) => item.status === "active") || null;

  return {
    cards: [
      { label: "账户余额", value: `¥${user.balance.toFixed(2)}`, tone: "brand" },
      { label: "有效订阅", value: String(subscriptions.filter((item) => item.status === "active").length), tone: "ok" },
      { label: "已支付订单", value: String(orders.filter((item) => item.status === "paid").length), tone: "gold" },
      { label: "未读通知", value: String(notifications.filter((item) => !item.read).length), tone: "warn" }
    ],
    currentSubscription,
    subscriptions,
    recentOrders: orders.slice(0, 5),
    recentTransactions: transactions.slice(0, 6),
    tickets: tickets.slice(0, 4),
    notifications: notifications.slice(0, 4),
    invite,
    announcements: db.announcements.slice(0, 4),
    nodes: db.nodes
  };
}

function makeAdminSummary(db) {
  const paidOrders = db.orders.filter((item) => item.status === "paid");
  const revenue = paidOrders.reduce((sum, item) => sum + Number(item.amount), 0);
  return {
    users: db.users.length,
    activeUsers: db.users.filter((item) => item.status === "active").length,
    plans: db.plans.length,
    subscriptions: db.subscriptions.filter((item) => item.status === "active").length,
    orders: db.orders.length,
    paidOrders: paidOrders.length,
    tickets: db.tickets.length,
    openTickets: db.tickets.filter((item) => item.status !== "closed").length,
    activeCoupons: db.coupons.filter((item) => item.active).length,
    auditLogs: db.auditLogs.length,
    revenue,
    monthlyRevenue: paidOrders.slice(0, 8).map((item, index) => ({
      label: `W${index + 1}`,
      value: Number(item.amount)
    }))
  };
}

function enrichOrder(order, db) {
  return {
    ...order,
    user: sanitizeUser(findUser(db, order.userId)),
    plan: findPlanAny(db, order.planId)
  };
}

function enrichSubscription(subscription, db) {
  const plan = findPlanAny(db, subscription.planId);
  return {
    ...subscription,
    plan,
    trafficPercent: plan && subscription.trafficTotalGb
      ? Math.round((subscription.trafficUsedGb / subscription.trafficTotalGb) * 100)
      : 0
  };
}

function enrichTicket(ticket, db) {
  return {
    ...ticket,
    user: sanitizeUser(findUser(db, ticket.userId))
  };
}

function getAuthContext(req, db) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const userId = sessions.get(token);
  return {
    token,
    user: userId ? db.users.find((item) => item.id === userId) || null : null
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    balance: user.balance,
    createdAt: user.createdAt,
    profile: user.profile
  };
}

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ version: 2 }, null, 2));
  }
}

function readDb() {
  const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (!raw.settings) {
    throw new Error("data/db.json 数据结构不完整");
  }
  raw.users = raw.users || [];
  raw.plans = raw.plans || [];
  raw.orders = raw.orders || [];
  raw.coupons = raw.coupons || [];
  raw.notifications = raw.notifications || [];
  raw.auditLogs = raw.auditLogs || [];
  raw.subscriptions = raw.subscriptions || [];
  raw.transactions = raw.transactions || [];
  raw.tickets = raw.tickets || [];
  raw.announcements = raw.announcements || [];
  raw.articles = raw.articles || [];
  raw.invites = raw.invites || [];
  raw.nodes = raw.nodes || [];
  return raw;
}

function writeDb(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (_error) {
        reject(createError(400, "请求体 JSON 格式错误"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function createSession(userId) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, userId);
  return token;
}

function validateRequired(body, keys) {
  const missing = keys.filter((key) => !String(body[key] || "").trim());
  if (missing.length) {
    throw createError(400, `${missing.join("、")} 必填`);
  }
}

function requireAuth(user) {
  if (!user) {
    throw createError(401, "需要登录");
  }
}

function requireAdmin(user) {
  requireAuth(user);
  if (!isAdmin(user)) {
    throw createError(403, "需要管理员权限");
  }
}

function isAdmin(user) {
  return user && user.role === "admin";
}

function createError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function assertEmailAvailable(db, email) {
  const normalized = normalizeEmail(email);
  if (db.users.some((item) => item.email === normalized)) {
    throw createError(409, "邮箱已存在");
  }
}

function findUser(db, id) {
  const user = db.users.find((item) => item.id === id);
  if (!user) throw createError(404, "用户不存在");
  return user;
}

function findPlan(db, id) {
  const plan = db.plans.find((item) => item.id === id && item.active);
  if (!plan) throw createError(404, "套餐不存在");
  return plan;
}

function findPlanAny(db, id) {
  const plan = db.plans.find((item) => item.id === id);
  if (!plan) throw createError(404, "套餐不存在");
  return plan;
}

function findOrder(db, id) {
  const order = db.orders.find((item) => item.id === id);
  if (!order) throw createError(404, "订单不存在");
  return order;
}

function findTicket(db, id) {
  const ticket = db.tickets.find((item) => item.id === id);
  if (!ticket) throw createError(404, "工单不存在");
  return ticket;
}

function findInvite(db, userId) {
  return db.invites.find((item) => item.userId === userId) || null;
}

function findCouponById(db, id) {
  const coupon = db.coupons.find((item) => item.id === id);
  if (!coupon) throw createError(404, "优惠券不存在");
  return coupon;
}

function findValidCoupon(db, code, amount) {
  const normalized = String(code || "").trim().toUpperCase();
  const coupon = db.coupons.find((item) => item.code === normalized && item.active);
  if (!coupon) {
    throw createError(404, "优惠码不存在或已失效");
  }
  if (Number(amount) < Number(coupon.minAmount || 0)) {
    throw createError(400, `订单金额未达到优惠码门槛 ${coupon.minAmount} 元`);
  }
  return coupon;
}

function computeCouponDiscount(coupon, amount) {
  if (coupon.type === "percent") {
    return Math.min(Number(amount), Math.round(Number(amount) * Number(coupon.value) / 100));
  }
  return Math.min(Number(amount), Number(coupon.value));
}

function findNode(db, id) {
  const node = db.nodes.find((item) => item.id === id);
  if (!node) throw createError(404, "节点不存在");
  return node;
}

function pushAuditLog(db, entry) {
  db.auditLogs.unshift({
    id: makeId("log"),
    createdAt: nowIso(),
    ...entry
  });
  db.auditLogs = db.auditLogs.slice(0, 300);
}

function hashPassword(password) {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(4).toString("hex")}`;
}

function randomCode(length) {
  return crypto.randomBytes(length).toString("hex").slice(0, length).toUpperCase();
}

function nowIso() {
  return new Date().toISOString();
}

function addDays(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}
