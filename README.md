# 流量光升级版全栈示例

这是一个围绕会员订阅平台做的升级版本地全栈项目，参考了会员中心 / 仪表盘类网站的产品结构，并扩展成更完整的演示系统。

## 当前能力

- 公开站点：首页、套餐中心、知识库、服务状态页
- 会员中心：仪表盘、订阅、订单、钱包、推广、工单、资料
- 管理后台：总览、用户管理、套餐配置、内容运营、运维营销、站点设置
- 运营能力：优惠券、站内通知、群发广播、审计日志
- 本地持久化：所有数据保存在 `data/db.json`
- 零依赖启动：只使用 Node.js 原生模块

## 启动

```bash
npm start
```

然后访问：

```text
http://localhost:3000
```

## 演示账号

- 普通用户：`demo@example.com / demo123`
- 管理员：`admin@example.com / admin123`

## GitHub + Render 部署

1. 把整个项目上传到 GitHub 仓库。
2. 打开 Render，选择 `New +` -> `Web Service`。
3. 连接你的 GitHub 仓库。
4. Render 会自动识别根目录里的 [render.yaml](/Users/jasonzeng/Desktop/稳定vpn/render.yaml)。
5. 确认启动命令是 `npm start`，然后点击部署。
6. 部署完成后，Render 会给你一个公开网址，所有人都可以通过该链接访问。

注意：

- 当前项目的数据保存在 [data/db.json](/Users/jasonzeng/Desktop/稳定vpn/data/db.json)。
- Render 的免费实例重启或重新部署后，本地文件数据可能被重置。
- 如果你想长期保存用户、订单、通知等数据，下一步建议改成数据库版本。

推荐流程：

```bash
git init
git add .
git commit -m "init deployable project"
git branch -M main
git remote add origin 你的GitHub仓库地址
git push -u origin main
```

## 目录

- [server.js](/Users/jasonzeng/Desktop/稳定vpn/server.js)
- [public/app.js](/Users/jasonzeng/Desktop/稳定vpn/public/app.js)
- [public/styles.css](/Users/jasonzeng/Desktop/稳定vpn/public/styles.css)
- [data/db.json](/Users/jasonzeng/Desktop/稳定vpn/data/db.json)

## 后续可以继续升级

- 切换到 MySQL / PostgreSQL
- 增加 JWT、刷新令牌、RBAC 权限模型
- 接入真实支付和异步回调
- 拆分为 Vue / React 前后端分离项目
- 接入短信、邮件、Webhook 和监控告警
