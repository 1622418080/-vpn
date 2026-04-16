const state = {
  token: localStorage.getItem("token") || "",
  route: location.hash || "#/",
  bootstrap: null,
  me: null,
  cache: {},
  flash: "",
  flashType: "success"
};

const publicNav = [
  { href: "#/", label: "首页" },
  { href: "#/pricing", label: "套餐" },
  { href: "#/knowledge", label: "知识库" },
  { href: "#/status", label: "状态页" }
];

const memberNav = [
  { href: "#/dashboard", label: "仪表盘", hint: "总览" },
  { href: "#/subscriptions", label: "订阅", hint: "流量与到期日" },
  { href: "#/orders", label: "订单", hint: "购买与支付" },
  { href: "#/wallet", label: "钱包", hint: "余额与流水" },
  { href: "#/notifications", label: "通知", hint: "系统消息" },
  { href: "#/referrals", label: "推广", hint: "邀请码与返利" },
  { href: "#/tickets", label: "工单", hint: "支持与沟通" },
  { href: "#/profile", label: "资料", hint: "账户信息" }
];

const adminNav = [
  { href: "#/admin", label: "后台总览", hint: "运营指标" },
  { href: "#/admin?tab=users", label: "用户管理", hint: "角色与余额" },
  { href: "#/admin?tab=plans", label: "套餐配置", hint: "上新与调整" },
  { href: "#/admin?tab=content", label: "内容运营", hint: "公告与文章" },
  { href: "#/admin?tab=ops", label: "运维营销", hint: "节点与优惠券" },
  { href: "#/admin?tab=settings", label: "站点设置", hint: "前台文案" }
];

window.addEventListener("hashchange", () => {
  state.route = location.hash || "#/";
  render();
});

init();

async function init() {
  await loadBootstrap();
  if (state.token) {
    await loadMe();
  }
  render();
}

async function loadBootstrap() {
  state.bootstrap = await api("/api/bootstrap");
}

async function loadMe() {
  try {
    state.me = await api("/api/auth/me");
  } catch (_error) {
    logout({ silent: true });
  }
}

function render() {
  const app = document.getElementById("app");
  const route = parseRoute();
  const isConsole = isConsoleRoute(route.path);
  app.innerHTML = `
    <div class="app-shell">
      ${renderTopbar(route)}
      <div class="${isConsole ? "layout" : ""}">
        ${isConsole ? renderSidebar(route) : ""}
        <main class="content">${renderPage(route)}</main>
      </div>
      <footer class="footer">
        <span>${escapeHtml(state.bootstrap.settings.siteName)} · 升级版本地全栈演示</span>
        <span>普通用户 demo@example.com / demo123 · 管理员 admin@example.com / admin123</span>
      </footer>
    </div>
  `;
  bindEvents();
  queueMicrotask(() => loadPageData(route));
}

function parseRoute() {
  const raw = (state.route || "#/").slice(1);
  const [pathPart, queryString = ""] = raw.split("?");
  return {
    path: pathPart || "/",
    query: new URLSearchParams(queryString)
  };
}

function isConsoleRoute(path) {
  return [
    "/dashboard",
    "/subscriptions",
    "/orders",
    "/wallet",
    "/notifications",
    "/referrals",
    "/tickets",
    "/profile",
    "/admin"
  ].includes(path);
}

function renderTopbar(route) {
  const user = state.me?.user;
  const authLinks = user
    ? `
      <span class="chip">${escapeHtml(user.name)} · ${escapeHtml(user.role)}</span>
      <button class="btn" data-action="logout">退出</button>
    `
    : `
      <a href="#/login">登录</a>
      <a href="#/register" class="btn-primary">注册</a>
    `;
  return `
    <header class="topbar">
      <a href="#/" class="brand">
        <div class="brand-mark">流</div>
        <div class="brand-copy">
          <strong>${escapeHtml(state.bootstrap.settings.siteName)}</strong>
          <span>${escapeHtml(state.bootstrap.settings.tagline)}</span>
        </div>
      </a>
      <nav class="nav">
        ${publicNav.map((item) => `<a href="${item.href}" class="${route.path === item.href.slice(1) ? "btn-dark" : ""}">${item.label}</a>`).join("")}
        ${user ? `<a href="#/dashboard" class="${route.path === "/dashboard" ? "btn-dark" : ""}">控制台</a>` : ""}
        ${user?.role === "admin" ? `<a href="#/admin" class="${route.path === "/admin" ? "btn-dark" : ""}">后台</a>` : ""}
        ${authLinks}
      </nav>
    </header>
  `;
}

function renderSidebar(route) {
  const user = state.me?.user;
  const consoleLinks = memberNav.map(renderSideLink).join("");
  const adminLinks = user?.role === "admin" ? adminNav.map(renderSideLink).join("") : "";
  return `
    <aside class="sidebar">
      <div class="side-section">
        <h3 class="side-title">${escapeHtml(user?.name || "访客")}</h3>
        <p class="muted">${escapeHtml(user?.email || "请登录后查看控制台")}</p>
        <div class="chip-row">
          <span class="chip">余额 ¥${Number(user?.balance || 0).toFixed(2)}</span>
          <span class="chip">${escapeHtml(user?.status || "guest")}</span>
        </div>
      </div>
      <div class="side-section">
        <h3 class="side-title">会员中心</h3>
        <div class="side-list">${consoleLinks}</div>
      </div>
      ${adminLinks ? `<div class="side-section"><h3 class="side-title">管理员</h3><div class="side-list">${adminLinks}</div></div>` : ""}
    </aside>
  `;

  function renderSideLink(item) {
    const active = route.path === item.href.slice(1) && (
      !route.query.get("tab") ||
      item.href.includes(`tab=${route.query.get("tab")}`)
    );
    return `
      <a href="${item.href}" class="side-link ${active ? "active" : ""}">
        <span>${item.label}</span>
        <small>${item.hint}</small>
      </a>
    `;
  }
}

function renderPage(route) {
  if (route.path === "/login") return renderAuthPage("login");
  if (route.path === "/register") return renderAuthPage("register");
  if (route.path === "/pricing") return renderPricingPage();
  if (route.path === "/knowledge") return renderKnowledgePage();
  if (route.path === "/status") return renderStatusPage();
  if (route.path === "/dashboard") return requireLogin(renderDashboardPage);
  if (route.path === "/subscriptions") return requireLogin(renderSubscriptionsPage);
  if (route.path === "/orders") return requireLogin(renderOrdersPage);
  if (route.path === "/wallet") return requireLogin(renderWalletPage);
  if (route.path === "/notifications") return requireLogin(renderNotificationsPage);
  if (route.path === "/referrals") return requireLogin(renderReferralsPage);
  if (route.path === "/tickets") return requireLogin(renderTicketsPage);
  if (route.path === "/profile") return requireLogin(renderProfilePage);
  if (route.path === "/admin") return requireAdmin(() => renderAdminPage(route.query.get("tab") || "overview"));
  return renderHomePage();
}

function renderHomePage() {
  const stats = state.bootstrap.stats;
  return `
    <section class="section">
      <div class="hero-grid">
        <div class="hero-card">
          <span class="eyebrow">全面升级版控制台</span>
          <h1>${escapeHtml(state.bootstrap.settings.heroTitle)}</h1>
          <p>${escapeHtml(state.bootstrap.settings.heroSubtitle)}</p>
          <div class="hero-actions">
            <a href="#/pricing" class="btn btn-primary">查看套餐</a>
            <a href="#/dashboard" class="btn btn-dark">进入控制台</a>
            <a href="#/status" class="btn btn-ghost">查看状态页</a>
          </div>
        </div>
        <div class="stats-grid">
          ${metricCard("活跃用户", stats.activeUsers)}
          ${metricCard("在线套餐", stats.plans)}
          ${metricCard("已支付订单", stats.paidOrders)}
          ${metricCard("可用优惠券", stats.activeCoupons)}
        </div>
      </div>
    </section>
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">产品能力</h2>
          <p class="muted">把公开站点和会员控制台连接到同一套数据模型。</p>
        </div>
      </div>
      <div class="grid-3">
        ${featureCard("会员中心", "仪表盘、订阅、订单、钱包、推广、工单和资料页都已打通。")}
        ${featureCard("服务透明度", "对外状态页展示节点延迟、负载与运行状态，适合产品公开站。")}
        ${featureCard("后台运营", "管理员可查看总览指标，调整用户、套餐、公告、文章和站点设置。")}
      </div>
    </section>
    <section class="section">
      <div class="section-head">
        <h2 class="section-title">套餐推荐</h2>
        <a href="#/pricing" class="chip">全部套餐</a>
      </div>
      <div class="grid-3">${state.bootstrap.plans.map(renderPlanCard).join("")}</div>
    </section>
    <section class="section">
      <div class="grid-2">
        <div>
          <div class="section-head">
            <h2 class="section-title">公告动态</h2>
          </div>
          <div class="grid-2">${state.bootstrap.announcements.slice(0, 4).map(renderAnnouncementCard).join("")}</div>
        </div>
        <div>
          <div class="section-head">
            <h2 class="section-title">知识库</h2>
          </div>
          <div class="grid-2">${state.bootstrap.articles.slice(0, 4).map(renderArticleCard).join("")}</div>
        </div>
      </div>
    </section>
  `;
}

function renderPricingPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">套餐中心</h2>
          <p class="muted">支持直接下单，创建后可在订单页一键模拟支付。</p>
        </div>
      </div>
      <div class="grid-3">${state.bootstrap.plans.map(renderPlanCard).join("")}</div>
    </section>
  `;
}

function renderKnowledgePage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">知识库</h2>
          <p class="muted">前台支持按关键词和分类扩展，当前为统一内容中心。</p>
        </div>
      </div>
      <div class="grid-2">${state.bootstrap.articles.map(renderArticleCard).join("")}</div>
    </section>
  `;
}

function renderStatusPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">服务状态</h2>
          <p class="muted">公开查看节点延迟、负载和健康度。</p>
        </div>
      </div>
      <div id="status-grid" class="grid-2">
        ${state.bootstrap.nodes.map(renderNodeCard).join("")}
      </div>
    </section>
  `;
}

function renderAuthPage(mode) {
  const isLogin = mode === "login";
  return `
    <section class="auth-wrap">
      <div class="auth-card">
        <div class="section-head">
          <div>
            <h2 class="section-title">${isLogin ? "账号登录" : "创建账号"}</h2>
            <p class="muted">${isLogin ? "登录后进入升级版会员控制台。" : "注册成功后会自动登录并赠送演示余额。"}</p>
          </div>
        </div>
        ${renderFlash()}
        <form class="auth-form" data-form="${mode}">
          ${isLogin ? "" : `<label>昵称<input name="name" placeholder="请输入昵称" required /></label>`}
          <label>邮箱<input name="email" type="email" placeholder="name@example.com" required /></label>
          <label>密码<input name="password" type="password" placeholder="请输入密码" required /></label>
          <button class="btn btn-primary" type="submit">${isLogin ? "登录" : "注册"}</button>
        </form>
      </div>
    </section>
  `;
}

function renderDashboardPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">仪表盘</h2>
          <p class="muted">会员总览、订阅状态、最新消息和服务节点。</p>
        </div>
      </div>
      <div id="dashboard-root" class="empty">正在加载仪表盘...</div>
    </section>
  `;
}

function renderSubscriptionsPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">订阅管理</h2>
          <p class="muted">查看有效期、流量使用比例和套餐速度档位。</p>
        </div>
      </div>
      <div id="subscriptions-root" class="empty">正在加载订阅数据...</div>
    </section>
  `;
}

function renderOrdersPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">订单中心</h2>
          <p class="muted">创建订单后可直接模拟支付，便于验证购买流程。</p>
        </div>
      </div>
      <div class="grid-2">
        <div class="form-card">
          <h3>创建新订单</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="create-order">
            <label>套餐
              <select name="planId">
                ${state.bootstrap.plans.map((plan) => `<option value="${plan.id}">${escapeHtml(plan.name)} · ¥${plan.price}/${escapeHtml(plan.period)}</option>`).join("")}
              </select>
            </label>
            <label>优惠码<input name="couponCode" placeholder="可选" /></label>
            <button class="btn btn-primary" type="submit">提交订单</button>
          </form>
        </div>
        <div id="orders-root" class="empty">正在加载订单...</div>
      </div>
    </section>
  `;
}

function renderWalletPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">钱包中心</h2>
          <p class="muted">查看余额、模拟充值和最近流水。</p>
        </div>
      </div>
      <div class="grid-2">
        <div class="form-card">
          <h3>模拟充值</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="topup">
            <label>充值金额<input name="amount" type="number" min="1" step="1" value="50" required /></label>
            <button class="btn btn-primary" type="submit">确认充值</button>
          </form>
        </div>
        <div id="wallet-root" class="empty">正在加载钱包数据...</div>
      </div>
    </section>
  `;
}

function renderNotificationsPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">通知中心</h2>
          <p class="muted">统一查看订单、订阅和系统消息。</p>
        </div>
        <button class="btn" data-action="mark-notifications-read">全部标记已读</button>
      </div>
      <div id="notifications-root" class="empty">正在加载通知...</div>
    </section>
  `;
}

function renderReferralsPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">推广返利</h2>
          <p class="muted">邀请码、点击数、邀请人数和奖励一体化展示。</p>
        </div>
      </div>
      <div id="referrals-root" class="empty">正在加载推广数据...</div>
    </section>
  `;
}

function renderTicketsPage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">工单支持</h2>
          <p class="muted">提交问题并在同页持续沟通。</p>
        </div>
      </div>
      <div class="grid-2">
        <div class="form-card">
          <h3>新建工单</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="create-ticket">
            <label>主题<input name="subject" required /></label>
            <label>优先级
              <select name="priority">
                <option value="normal">normal</option>
                <option value="high">high</option>
                <option value="low">low</option>
              </select>
            </label>
            <label>问题描述<textarea name="content" required></textarea></label>
            <button class="btn btn-primary" type="submit">提交工单</button>
          </form>
        </div>
        <div id="tickets-root" class="empty">正在加载工单...</div>
      </div>
    </section>
  `;
}

function renderProfilePage() {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">个人资料</h2>
          <p class="muted">维护昵称、手机号、公司和个人简介。</p>
        </div>
      </div>
      <div id="profile-root" class="empty">正在加载资料...</div>
    </section>
  `;
}

function renderAdminPage(tab) {
  return `
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">管理员后台</h2>
          <p class="muted">查看运营总览并管理用户、套餐、内容和站点配置。</p>
        </div>
      </div>
      <div id="admin-root" data-admin-tab="${escapeHtml(tab)}" class="empty">正在加载后台数据...</div>
    </section>
  `;
}

function requireLogin(renderer) {
  if (!state.me?.user) {
    return `
      <section class="auth-wrap">
        <div class="auth-card">
          <h2 class="section-title">请先登录</h2>
          <p class="muted">登录后即可进入升级版控制台。</p>
          <div class="hero-actions">
            <a href="#/login" class="btn btn-primary">去登录</a>
            <a href="#/register" class="btn">去注册</a>
          </div>
        </div>
      </section>
    `;
  }
  return renderer();
}

function requireAdmin(renderer) {
  if (!state.me?.user || state.me.user.role !== "admin") {
    return `
      <section class="auth-wrap">
        <div class="auth-card">
          <h2 class="section-title">需要管理员权限</h2>
          <p class="muted">请使用管理员账号体验后台功能。</p>
        </div>
      </section>
    `;
  }
  return renderer();
}

async function loadPageData(route) {
  try {
    if (route.path === "/dashboard") {
      const data = await api("/api/dashboard");
      document.getElementById("dashboard-root").outerHTML = renderDashboardData(data);
    }
    if (route.path === "/subscriptions") {
      const data = await api("/api/subscriptions");
      document.getElementById("subscriptions-root").outerHTML = renderSubscriptionsData(data);
    }
    if (route.path === "/orders") {
      const data = await api("/api/orders");
      document.getElementById("orders-root").outerHTML = renderOrdersData(data);
      bindActionButtons();
    }
    if (route.path === "/wallet") {
      const data = await api("/api/wallet");
      document.getElementById("wallet-root").outerHTML = renderWalletData(data);
    }
    if (route.path === "/notifications") {
      const data = await api("/api/notifications");
      document.getElementById("notifications-root").outerHTML = renderNotificationsData(data);
    }
    if (route.path === "/referrals") {
      const data = await api("/api/referrals");
      document.getElementById("referrals-root").outerHTML = renderReferralsData(data);
    }
    if (route.path === "/tickets") {
      const data = await api("/api/tickets");
      document.getElementById("tickets-root").outerHTML = renderTicketsData(data);
    }
    if (route.path === "/profile") {
      const data = await api("/api/profile");
      document.getElementById("profile-root").outerHTML = renderProfileData(data);
    }
    if (route.path === "/admin") {
      const tab = route.query.get("tab") || "overview";
      const [summary, users, plans, orders, tickets, settings, coupons, nodes] = await Promise.all([
        api("/api/admin/summary"),
        api("/api/admin/users"),
        api("/api/admin/plans"),
        api("/api/orders"),
        api("/api/tickets"),
        api("/api/admin/settings"),
        api("/api/admin/coupons"),
        api("/api/admin/nodes")
      ]);
      const auditLogs = await api("/api/admin/audit-logs");
      document.getElementById("admin-root").outerHTML = renderAdminData(tab, {
        summary,
        users,
        plans,
        orders,
        tickets,
        settings,
        coupons,
        nodes,
        auditLogs
      });
    }
    bindEvents();
  } catch (error) {
    const target = document.querySelector(".empty");
    if (target) {
      target.textContent = error.message;
    }
  }
}

function renderDashboardData(data) {
  return `
    <div id="dashboard-root">
      <div class="kpi-row">
        ${data.cards.map((card) => `
          <div class="card">
            <span class="muted">${escapeHtml(card.label)}</span>
            <div class="big-number">${escapeHtml(card.value)}</div>
          </div>
        `).join("")}
      </div>
      <div class="dashboard-grid" style="margin-top:18px;">
        <div class="card">
          <h3>当前订阅</h3>
          ${data.currentSubscription ? `
            <p>${escapeHtml(data.currentSubscription.plan.name)} · 到期 ${formatDate(data.currentSubscription.expiresAt)}</p>
            <div class="progress"><span style="width:${data.currentSubscription.trafficPercent}%"></span></div>
            <p class="muted">已用 ${data.currentSubscription.trafficUsedGb} / ${data.currentSubscription.trafficTotalGb} GB · ${data.currentSubscription.plan.speed}</p>
          ` : `<p class="muted">暂无有效订阅，可前往订单页下单。</p>`}
        </div>
        <div class="card">
          <h3>推广表现</h3>
          <p>邀请码 <strong>${escapeHtml(data.invite?.code || "-")}</strong></p>
          <p class="muted">邀请 ${data.invite?.invitedCount || 0} 人 · 点击 ${data.invite?.clicks || 0} · 奖励 ¥${data.invite?.reward || 0}</p>
        </div>
        <div class="table-card">
          <h3>最近订单</h3>
          ${renderMiniTable(["订单号", "套餐", "状态"], data.recentOrders.map((item) => [item.id, item.plan?.name || "-", statusPill(item.status)]), true)}
        </div>
        <div class="table-card">
          <h3>最近流水</h3>
          ${renderMiniTable(["类型", "金额", "说明"], data.recentTransactions.map((item) => [item.type, money(item.amount), item.note]), false)}
        </div>
        <div class="card">
          <h3>最近通知</h3>
          ${data.notifications.map((item) => `<div class="message"><strong>${escapeHtml(item.title)}</strong><br /><span class="muted">${escapeHtml(item.content)}</span></div>`).join("") || `<p class="muted">暂无通知</p>`}
        </div>
        <div class="card">
          <h3>服务节点</h3>
          ${data.nodes.map((node) => `<div class="message"><strong>${escapeHtml(node.name)}</strong><br /><span class="muted">${escapeHtml(node.region)} · ${node.latencyMs}ms · 负载 ${node.load}% · ${escapeHtml(node.status)}</span></div>`).join("")}
        </div>
        <div class="card">
          <h3>最新公告</h3>
          ${data.announcements.map((item) => `<div class="message"><strong>${escapeHtml(item.title)}</strong><br /><span class="muted">${escapeHtml(item.content)}</span></div>`).join("")}
        </div>
      </div>
    </div>
  `;
}

function renderSubscriptionsData(items) {
  if (!items.length) {
    return `<div id="subscriptions-root" class="empty">暂无订阅记录。</div>`;
  }
  return `
    <div id="subscriptions-root" class="grid-2">
      ${items.map((item) => `
        <div class="card">
          <div class="split">
            <h3>${escapeHtml(item.plan.name)}</h3>
            ${statusPill(item.status)}
          </div>
          <p>${escapeHtml(item.plan.description)}</p>
          <div class="progress"><span style="width:${item.trafficPercent}%"></span></div>
          <p class="muted">已用 ${item.trafficUsedGb} / ${item.trafficTotalGb} GB · ${escapeHtml(item.plan.speed)}</p>
          <p class="muted">开始 ${formatDate(item.startedAt)} · 到期 ${formatDate(item.expiresAt)}</p>
        </div>
      `).join("")}
    </div>
  `;
}

function renderOrdersData(items) {
  return `
    <div id="orders-root" class="table-card">
      <h3>订单列表</h3>
      ${items.length ? `
        <table class="table">
          <thead><tr><th>订单号</th><th>套餐</th><th>应付金额</th><th>优惠</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            ${items.map((item) => `
              <tr>
                <td>${escapeHtml(item.id)}</td>
                <td>${escapeHtml(item.plan?.name || "-")}</td>
                <td>${money(item.amount)}</td>
                <td>${item.couponCode ? `${escapeHtml(item.couponCode)} · -${money(item.discountAmount || 0)}` : "-"}</td>
                <td>${statusPill(item.status)}</td>
                <td>${item.status === "pending" ? `<button class="btn" data-pay-order="${item.id}">模拟支付</button>` : "已完成"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      ` : `<div class="empty">暂无订单</div>`}
    </div>
  `;
}

function renderWalletData(data) {
  return `
    <div id="wallet-root" class="table-card">
      <h3>钱包概览</h3>
      <p><strong>当前余额 ${money(data.balance)}</strong></p>
      ${renderMiniTable(["类型", "金额", "说明"], data.transactions.map((item) => [item.type, money(item.amount), item.note]), false)}
    </div>
  `;
}

function renderNotificationsData(items) {
  return `
    <div id="notifications-root">
      ${items.length ? items.map((item) => `
        <article class="ticket-card">
          <div class="split">
            <h3>${escapeHtml(item.title)}</h3>
            <span class="status ${item.read ? "closed" : "brand"}">${item.read ? "read" : "unread"}</span>
          </div>
          <p>${escapeHtml(item.content)}</p>
          <p class="muted">${escapeHtml(item.level)} · ${formatDate(item.createdAt)}</p>
        </article>
      `).join("") : `<div class="empty">暂无通知</div>`}
    </div>
  `;
}

function renderReferralsData(data) {
  return `
    <div id="referrals-root" class="grid-2">
      <div class="card">
        <h3>我的邀请码</h3>
        <div class="big-number">${escapeHtml(data.invite?.code || "-")}</div>
        <p class="muted">点击 ${data.invite?.clicks || 0} · 邀请 ${data.invite?.invitedCount || 0} · 奖励 ${money(data.invite?.reward || 0)}</p>
      </div>
      <div class="table-card">
        <h3>返利榜单</h3>
        ${renderMiniTable(["邀请码", "邀请人数", "奖励"], data.leaderboard.map((item) => [item.code, String(item.invitedCount), money(item.reward)]), false)}
      </div>
    </div>
  `;
}

function renderTicketsData(items) {
  return `
    <div id="tickets-root">
      ${items.length ? items.map((ticket) => `
        <article class="ticket-card">
          <div class="split">
            <h3>${escapeHtml(ticket.subject)}</h3>
            ${statusPill(ticket.status)}
          </div>
          <p class="muted">${escapeHtml(ticket.priority)} · ${formatDate(ticket.updatedAt)}</p>
          ${ticket.messages.map((message) => `
            <div class="message">
              <strong>${escapeHtml(message.author)}</strong>
              <br />
              ${escapeHtml(message.content)}
            </div>
          `).join("")}
          <form class="form-grid" data-form="reply-ticket" data-ticket-id="${ticket.id}">
            <textarea name="content" placeholder="继续回复此工单" required></textarea>
            <select name="status">
              <option value="">保持当前状态</option>
              <option value="open">open</option>
              <option value="closed">closed</option>
            </select>
            <button class="btn" type="submit">发送回复</button>
          </form>
        </article>
      `).join("") : `<div class="empty">暂无工单</div>`}
    </div>
  `;
}

function renderProfileData(data) {
  const user = data.user;
  return `
    <div id="profile-root" class="grid-2">
      <div class="card">
        <h3>账户信息</h3>
        <p><strong>${escapeHtml(user.name)}</strong></p>
        <p class="muted">${escapeHtml(user.email)} · ${escapeHtml(user.role)} · ${escapeHtml(user.status)}</p>
        <p class="muted">注册于 ${formatDate(user.createdAt)}</p>
        <p class="muted">邀请码 ${escapeHtml(data.invite?.code || "-")}</p>
      </div>
      <div class="form-card">
        <h3>编辑资料</h3>
        ${renderFlash()}
        <form class="form-grid" data-form="update-profile">
          <label>昵称<input name="name" value="${escapeAttr(user.name)}" required /></label>
          <label>手机号<input name="phone" value="${escapeAttr(user.profile?.phone || "")}" /></label>
          <label>公司<input name="company" value="${escapeAttr(user.profile?.company || "")}" /></label>
          <label>简介<textarea name="bio">${escapeHtml(user.profile?.bio || "")}</textarea></label>
          <button class="btn btn-primary" type="submit">保存资料</button>
        </form>
      </div>
    </div>
  `;
}

function renderAdminData(tab, data) {
  if (tab === "users") {
    return `
      <div id="admin-root" class="grid-2">
        <div class="table-card">
          <h3>用户列表</h3>
          <table class="table">
            <thead><tr><th>姓名</th><th>邮箱</th><th>角色</th><th>状态</th><th>余额</th></tr></thead>
            <tbody>${data.users.map((user) => `<tr><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.email)}</td><td>${escapeHtml(user.role)}</td><td>${escapeHtml(user.status)}</td><td>${money(user.balance)}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="form-card">
          <h3>调整用户余额</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="admin-adjust-user">
            <label>用户
              <select name="userId">${data.users.map((user) => `<option value="${user.id}">${escapeHtml(user.name)} · ${escapeHtml(user.email)}</option>`).join("")}</select>
            </label>
            <label>增减金额<input name="balanceDelta" type="number" step="1" value="20" required /></label>
            <label>角色
              <select name="role">
                <option value="">不修改</option>
                <option value="user">user</option>
                <option value="admin">admin</option>
              </select>
            </label>
            <label>状态
              <select name="status">
                <option value="">不修改</option>
                <option value="active">active</option>
                <option value="suspended">suspended</option>
              </select>
            </label>
            <button class="btn btn-primary" type="submit">应用调整</button>
          </form>
        </div>
      </div>
    `;
  }
  if (tab === "plans") {
    return `
      <div id="admin-root" class="grid-2">
        <div class="table-card">
          <h3>套餐列表</h3>
          <table class="table">
            <thead><tr><th>名称</th><th>价格</th><th>流量</th><th>状态</th></tr></thead>
            <tbody>${data.plans.map((plan) => `<tr><td>${escapeHtml(plan.name)}</td><td>${money(plan.price)}/${escapeHtml(plan.period)}</td><td>${plan.trafficGb} GB</td><td>${escapeHtml(String(plan.active))}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="form-card">
          <h3>新增套餐</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="admin-create-plan">
            <label>名称<input name="name" required /></label>
            <div class="form-grid two">
              <label>价格<input name="price" type="number" min="0" required /></label>
              <label>周期<input name="period" value="月付" required /></label>
            </div>
            <div class="form-grid two">
              <label>标签<input name="badge" /></label>
              <label>流量 GB<input name="trafficGb" type="number" value="200" required /></label>
            </div>
            <label>速度<input name="speed" value="500 Mbps" /></label>
            <label>描述<textarea name="description"></textarea></label>
            <label>特性（每行一个）<textarea name="features"></textarea></label>
            <button class="btn btn-primary" type="submit">创建套餐</button>
          </form>
        </div>
      </div>
    `;
  }
  if (tab === "content") {
    return `
      <div id="admin-root" class="grid-2">
        <div class="form-card">
          <h3>发布公告</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="admin-create-announcement">
            <label>标题<input name="title" required /></label>
            <label>级别
              <select name="level">
                <option value="info">info</option>
                <option value="success">success</option>
                <option value="warning">warning</option>
              </select>
            </label>
            <label>内容<textarea name="content" required></textarea></label>
            <button class="btn btn-primary" type="submit">发布公告</button>
          </form>
        </div>
        <div class="form-card">
          <h3>新增文章</h3>
          <form class="form-grid" data-form="admin-create-article">
            <label>标题<input name="title" required /></label>
            <label>分类<input name="category" required /></label>
            <label>摘要<textarea name="excerpt" required></textarea></label>
            <label>正文<textarea name="content" required></textarea></label>
            <button class="btn btn-primary" type="submit">保存文章</button>
          </form>
        </div>
      </div>
    `;
  }
  if (tab === "settings") {
    return `
      <div id="admin-root" class="grid-2">
        <div class="form-card">
          <h3>站点设置</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="admin-update-settings">
            <label>站点名<input name="siteName" value="${escapeAttr(data.settings.siteName)}" required /></label>
            <label>副标题<input name="tagline" value="${escapeAttr(data.settings.tagline)}" required /></label>
            <label>首页标题<textarea name="heroTitle" required>${escapeHtml(data.settings.heroTitle)}</textarea></label>
            <label>首页副文案<textarea name="heroSubtitle" required>${escapeHtml(data.settings.heroSubtitle)}</textarea></label>
            <label>支持邮箱<input name="supportEmail" value="${escapeAttr(data.settings.supportEmail)}" required /></label>
            <button class="btn btn-primary" type="submit">保存设置</button>
          </form>
        </div>
        <div class="table-card">
          <h3>当前设置预览</h3>
          <div class="timeline">
            <div class="timeline-item"><strong>站点名</strong><span>${escapeHtml(data.settings.siteName)}</span></div>
            <div class="timeline-item"><strong>副标题</strong><span>${escapeHtml(data.settings.tagline)}</span></div>
            <div class="timeline-item"><strong>客服邮箱</strong><span>${escapeHtml(data.settings.supportEmail)}</span></div>
          </div>
        </div>
      </div>
    `;
  }

  if (tab === "ops") {
    return `
      <div id="admin-root" class="grid-2">
        <div class="table-card">
          <h3>优惠券列表</h3>
          <table class="table">
            <thead><tr><th>代码</th><th>类型</th><th>面值</th><th>门槛</th><th>状态</th></tr></thead>
            <tbody>${data.coupons.map((item) => `<tr><td>${escapeHtml(item.code)}</td><td>${escapeHtml(item.type)}</td><td>${item.type === "percent" ? `${item.value}%` : money(item.value)}</td><td>${money(item.minAmount || 0)}</td><td>${escapeHtml(String(item.active))}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="form-card">
          <h3>新增优惠券</h3>
          ${renderFlash()}
          <form class="form-grid" data-form="admin-create-coupon">
            <label>优惠码<input name="code" required /></label>
            <div class="form-grid two">
              <label>类型
                <select name="type">
                  <option value="percent">percent</option>
                  <option value="flat">flat</option>
                </select>
              </label>
              <label>面值<input name="value" type="number" min="1" required /></label>
            </div>
            <label>门槛金额<input name="minAmount" type="number" min="0" value="0" /></label>
            <label>描述<textarea name="description"></textarea></label>
            <button class="btn btn-primary" type="submit">创建优惠券</button>
          </form>
        </div>
        <div class="form-card">
          <h3>群发站内通知</h3>
          <form class="form-grid" data-form="admin-broadcast">
            <label>标题<input name="title" required /></label>
            <label>级别
              <select name="level">
                <option value="info">info</option>
                <option value="success">success</option>
                <option value="warning">warning</option>
              </select>
            </label>
            <label>内容<textarea name="content" required></textarea></label>
            <button class="btn btn-primary" type="submit">发送广播</button>
          </form>
        </div>
        <div class="table-card">
          <h3>节点列表</h3>
          <table class="table">
            <thead><tr><th>名称</th><th>区域</th><th>延迟</th><th>负载</th><th>状态</th></tr></thead>
            <tbody>${data.nodes.map((node) => `<tr><td>${escapeHtml(node.name)}</td><td>${escapeHtml(node.region)}</td><td>${node.latencyMs}ms</td><td>${node.load}%</td><td>${escapeHtml(node.status)}</td></tr>`).join("")}</tbody>
          </table>
        </div>
        <div class="form-card">
          <h3>新增节点</h3>
          <form class="form-grid" data-form="admin-create-node">
            <label>名称<input name="name" required /></label>
            <div class="form-grid two">
              <label>区域<input name="region" required /></label>
              <label>状态
                <select name="status">
                  <option value="online">online</option>
                  <option value="degraded">degraded</option>
                  <option value="offline">offline</option>
                </select>
              </label>
            </div>
            <div class="form-grid two">
              <label>延迟 ms<input name="latencyMs" type="number" min="1" value="80" required /></label>
              <label>负载 %<input name="load" type="number" min="0" max="100" value="35" required /></label>
            </div>
            <button class="btn btn-primary" type="submit">创建节点</button>
          </form>
        </div>
      </div>
    `;
  }

  return `
    <div id="admin-root">
      <div class="kpi-row">
        ${metricCard("注册用户", data.summary.users)}
        ${metricCard("活跃用户", data.summary.activeUsers)}
        ${metricCard("有效订阅", data.summary.subscriptions)}
        ${metricCard("累计收入", money(data.summary.revenue))}
      </div>
      <div class="admin-grid" style="margin-top:18px;">
        <div class="table-card">
          <h3>运营概览</h3>
          <div class="timeline">
            <div class="timeline-item"><strong>套餐总数</strong><span>${data.summary.plans}</span></div>
            <div class="timeline-item"><strong>订单总数</strong><span>${data.summary.orders}</span></div>
            <div class="timeline-item"><strong>已支付订单</strong><span>${data.summary.paidOrders}</span></div>
            <div class="timeline-item"><strong>开放工单</strong><span>${data.summary.openTickets}</span></div>
            <div class="timeline-item"><strong>可用优惠券</strong><span>${data.summary.activeCoupons}</span></div>
            <div class="timeline-item"><strong>审计记录</strong><span>${data.summary.auditLogs}</span></div>
          </div>
        </div>
        <div class="table-card">
          <h3>近期开票</h3>
          ${renderMiniTable(["周期", "金额"], data.summary.monthlyRevenue.map((item) => [item.label, money(item.value)]), false)}
        </div>
        <div class="table-card">
          <h3>最新订单</h3>
          ${renderMiniTable(["订单", "用户", "金额"], data.orders.slice(0, 6).map((item) => [item.id, item.user?.name || "-", money(item.amount)]), false)}
        </div>
        <div class="table-card">
          <h3>工单快照</h3>
          ${renderMiniTable(["主题", "状态", "用户"], data.tickets.slice(0, 6).map((item) => [item.subject, item.status, item.user?.name || "-"]), false)}
        </div>
        <div class="table-card">
          <h3>最近审计日志</h3>
          ${renderMiniTable(["时间", "动作", "说明"], data.auditLogs.slice(0, 6).map((item) => [formatDate(item.createdAt), item.action, item.detail]), false)}
        </div>
      </div>
    </div>
  `;
}

function renderPlanCard(plan) {
  return `
    <article class="feature-card">
      <span class="badge">${escapeHtml(plan.badge || "套餐")}</span>
      <h3>${escapeHtml(plan.name)}</h3>
      <div class="big-number">${money(plan.price)}<span class="muted"> / ${escapeHtml(plan.period)}</span></div>
      <p>${escapeHtml(plan.description)}</p>
      <ul class="list">${plan.features.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      <div class="card-actions">
        <span class="chip">${plan.trafficGb} GB</span>
        <span class="chip">${escapeHtml(plan.speed)}</span>
      </div>
      <div class="hero-actions">
        <button class="btn btn-primary" data-buy-plan="${plan.id}">立即订阅</button>
      </div>
    </article>
  `;
}

function renderAnnouncementCard(item) {
  return `
    <article class="announcement-card">
      <div class="split">
        <strong>${escapeHtml(item.title)}</strong>
        ${statusPill(item.level === "warning" ? "warning" : item.level === "success" ? "brand" : "open")}
      </div>
      <p>${escapeHtml(item.content)}</p>
      <span class="muted">${formatDate(item.createdAt)}</span>
    </article>
  `;
}

function renderArticleCard(item) {
  return `
    <article class="article-card">
      <span class="badge">${escapeHtml(item.category)}</span>
      <h3>${escapeHtml(item.title)}</h3>
      <p>${escapeHtml(item.excerpt)}</p>
      <p class="muted">${escapeHtml(item.content)}</p>
    </article>
  `;
}

function renderNodeCard(node) {
  return `
    <article class="card">
      <div class="split">
        <h3>${escapeHtml(node.name)}</h3>
        ${statusPill(node.status)}
      </div>
      <p class="muted">${escapeHtml(node.region)} · 延迟 ${node.latencyMs}ms</p>
      <div class="progress"><span style="width:${node.load}%"></span></div>
      <p class="muted">当前负载 ${node.load}%</p>
    </article>
  `;
}

function renderMiniTable(headers, rows, allowHtml) {
  return `
    <table class="table">
      <thead><tr>${headers.map((item) => `<th>${escapeHtml(item)}</th>`).join("")}</tr></thead>
      <tbody>
        ${rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${allowHtml ? cell : escapeHtml(cell)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}">暂无数据</td></tr>`}
      </tbody>
    </table>
  `;
}

function metricCard(label, value) {
  return `
    <div class="card">
      <span class="muted">${escapeHtml(String(label))}</span>
      <div class="big-number">${escapeHtml(String(value))}</div>
    </div>
  `;
}

function featureCard(title, text) {
  return `
    <article class="feature-card">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
    </article>
  `;
}

function renderFlash() {
  return state.flash ? `<div class="notice ${state.flashType === "error" ? "error" : ""}">${escapeHtml(state.flash)}</div>` : "";
}

function bindEvents() {
  document.querySelectorAll("[data-form]").forEach((form) => {
    form.addEventListener("submit", handleFormSubmit);
  });
  bindActionButtons();
}

function bindActionButtons() {
  document.querySelectorAll("[data-buy-plan]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!state.me?.user) {
        setFlash("请先登录再购买套餐。", "error");
        location.hash = "#/login";
        return;
      }
      await api("/api/orders", {
        method: "POST",
        body: { planId: button.dataset.buyPlan }
      });
      setFlash("订单已创建，请前往订单页完成支付。");
      location.hash = "#/orders";
    });
  });

  document.querySelectorAll("[data-pay-order]").forEach((button) => {
    button.addEventListener("click", async () => {
      await api(`/api/orders/${button.dataset.payOrder}/pay`, { method: "POST" });
      setFlash("支付成功，已生成订阅。");
      render();
    });
  });

  document.querySelectorAll("[data-action='logout']").forEach((button) => {
    button.addEventListener("click", () => logout());
  });

  document.querySelectorAll("[data-action='mark-notifications-read']").forEach((button) => {
    button.addEventListener("click", async () => {
      await api("/api/notifications/read", { method: "POST" });
      setFlash("通知已全部标记为已读。");
      render();
    });
  });
}

async function handleFormSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const type = form.dataset.form;
  const data = Object.fromEntries(new FormData(form).entries());

  try {
    if (type === "login") {
      const result = await api("/api/auth/login", { method: "POST", body: data });
      await finishAuth(result);
      setFlash("登录成功。");
      location.hash = "#/dashboard";
      return;
    }
    if (type === "register") {
      const result = await api("/api/auth/register", { method: "POST", body: data });
      await finishAuth(result);
      setFlash("注册成功，欢迎加入。");
      location.hash = "#/dashboard";
      return;
    }
    if (type === "create-order") {
      await api("/api/orders", { method: "POST", body: data });
      setFlash("订单已创建。");
      render();
      return;
    }
    if (type === "topup") {
      await api("/api/wallet/topup", { method: "POST", body: data });
      await loadMe();
      setFlash("余额已充值。");
      render();
      return;
    }
    if (type === "create-ticket") {
      await api("/api/tickets", { method: "POST", body: data });
      setFlash("工单已提交。");
      render();
      return;
    }
    if (type === "reply-ticket") {
      await api(`/api/tickets/${form.dataset.ticketId}/reply`, { method: "POST", body: data });
      setFlash("回复已发送。");
      render();
      return;
    }
    if (type === "update-profile") {
      await api("/api/profile", { method: "PATCH", body: data });
      await loadMe();
      setFlash("资料已更新。");
      render();
      return;
    }
    if (type === "admin-adjust-user") {
      const { userId, ...payload } = data;
      const body = {
        balanceDelta: payload.balanceDelta ? Number(payload.balanceDelta) : undefined,
        role: payload.role || undefined,
        status: payload.status || undefined
      };
      await api(`/api/admin/users/${userId}`, { method: "PATCH", body });
      await loadBootstrap();
      setFlash("用户调整已生效。");
      render();
      return;
    }
    if (type === "admin-create-plan") {
      await api("/api/admin/plans", {
        method: "POST",
        body: {
          ...data,
          price: Number(data.price),
          trafficGb: Number(data.trafficGb),
          features: String(data.features || "").split("\n").map((item) => item.trim()).filter(Boolean)
        }
      });
      await loadBootstrap();
      setFlash("套餐已创建。");
      render();
      return;
    }
    if (type === "admin-create-announcement") {
      await api("/api/admin/announcements", { method: "POST", body: data });
      await loadBootstrap();
      setFlash("公告已发布。");
      render();
      return;
    }
    if (type === "admin-create-coupon") {
      await api("/api/admin/coupons", {
        method: "POST",
        body: {
          ...data,
          value: Number(data.value),
          minAmount: Number(data.minAmount || 0)
        }
      });
      setFlash("优惠券已创建。");
      render();
      return;
    }
    if (type === "admin-broadcast") {
      const result = await api("/api/admin/broadcast", {
        method: "POST",
        body: data
      });
      setFlash(`广播已发送，覆盖 ${result.sent} 个用户。`);
      render();
      return;
    }
    if (type === "admin-create-node") {
      await api("/api/admin/nodes", {
        method: "POST",
        body: {
          ...data,
          latencyMs: Number(data.latencyMs),
          load: Number(data.load)
        }
      });
      setFlash("节点已创建。");
      render();
      return;
    }
    if (type === "admin-create-article") {
      await api("/api/admin/articles", { method: "POST", body: data });
      await loadBootstrap();
      setFlash("文章已保存。");
      render();
      return;
    }
    if (type === "admin-update-settings") {
      await api("/api/admin/settings", { method: "PATCH", body: data });
      await loadBootstrap();
      setFlash("站点设置已更新。");
      render();
    }
  } catch (error) {
    setFlash(error.message, "error");
    render();
  }
}

async function finishAuth(result) {
  state.token = result.token;
  localStorage.setItem("token", result.token);
  await loadBootstrap();
  await loadMe();
}

async function logout(options = {}) {
  if (state.token && !options.silent) {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (_error) {
      // Ignore logout errors.
    }
  }
  localStorage.removeItem("token");
  state.token = "";
  state.me = null;
  if (!options.silent) {
    setFlash("你已退出登录。");
    location.hash = "#/";
  }
  render();
}

function setFlash(message, type = "success") {
  state.flash = message;
  state.flashType = type;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "请求失败");
  }
  return data;
}

function money(value) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

function formatDate(value) {
  return new Date(value).toLocaleString("zh-CN");
}

function statusPill(status) {
  const safe = escapeHtml(String(status || ""));
  return `<span class="status ${safe}">${safe}</span>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}
