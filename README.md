# 渐专注 FocusFlow

渐专注是一款面向个人学习和工作的专注管理应用。用户可以将任务安排为专注块，在计时前明确下一步和完成标准，在结束后根据实际专注记录复盘，并为下次继续保留线索。

当前仓库用于部署 FocusFlow API。下文介绍完整项目，涉及 Android 构建和测试的步骤需要同时包含 `mobile/` 和 `backend/` 的完整项目源码。

## 主要功能

| 功能 | 说明 |
| --- | --- |
| 任务和计划 | 根据引导问卷生成初始专注计划，支持调整专注块时长、每日块数和目标完成率，也可设置任务优先级、排期和截止日期。 |
| 专注会话 | 支持按任务计时和自由专注，区分完成、中断和跳过，按实际专注时长记录。任务是否完成由用户确认。 |
| 断点恢复 | 本地保存进行中的专注草稿。专注记录及任务的下一步备注支持排队重试，重复提交同一专注会话时由服务端去重。 |
| 统计与花园 | 根据实际记录展示专注时长、完成情况和周报。完成的专注会话会计入花园成长。 |
| Android 专注防护 | 支持普通计时、白名单和深度屏蔽模式。应用限制、悬浮提示和勿扰分别依赖设备的无障碍、悬浮窗和勿扰权限，权限不足时仍可使用基础计时。 |
| AI 辅助 | 可通过后端接入 DeepSeek，将文本解析为任务、将大任务拆成专注块，或生成下一步和完成标准建议。 |

## 技术栈与目录

项目通过 npm Workspaces 管理客户端和 API。Android 客户端使用 Expo、React Native、Expo Router 和 TypeScript，通过本地 Kotlin 模块接入系统防护能力。API 使用 Fastify、TypeScript、Prisma 和 PostgreSQL，提供账号认证、计划、任务、会话、目标和 AI 接口。

```text
mobile/
├── app/                  # 页面与 Expo Router 路由
├── src/                  # 通用组件、API 客户端、本地缓存与业务逻辑
├── modules/focus-guard/  # Android 专注防护模块
├── android/              # Android 原生构建工程
└── tests/                # 移动端业务逻辑测试
backend/
├── src/                  # Fastify 启动入口和业务路由
├── prisma/               # 数据模型和数据库迁移
└── tests/                # API 路由与集成测试
```

## 本地开发

准备 Node.js 22.13 或更高的 22.x 版本、npm 和 PostgreSQL。构建 Android 应用还需要 JDK 17、Android SDK，以及一台已启动的模拟器或开启 USB 调试的真机。

### 1. 安装依赖并准备数据库

在 PostgreSQL 中创建开发数据库，并确保开发账号有权在该库中建表。以下命令从项目根目录执行。

```bash
npm ci
```

在 `backend/.env` 中设置 `DATABASE_URL`。示例连接地址如下。

```dotenv
DATABASE_URL=postgresql://focusflow:local_password@localhost:5432/focusflow?schema=public
```

```bash
npm run db:gen -w backend
npm run db:deploy -w backend
npm run dev:backend
```

API 默认监听 `4000` 端口。访问 `http://localhost:4000/health` 可检查服务进程是否启动，注册或登录可进一步检查数据库连接。

### 2. 配置并运行 Android 客户端

在 `mobile/.env` 中设置 API 地址，末尾包含 `/api`。Android Studio 自带模拟器可使用以下地址。

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/api
```

通过局域网调试真机时，将 `10.0.2.2` 替换为开发电脑的局域网 IP，并确保设备可以访问该端口。若通过 USB 调试，可执行 `adb reverse tcp:4000 tcp:4000`，并将地址设为 `http://localhost:4000/api`。

```bash
npm run android -w mobile
```

首次运行会构建并安装包含原生防护模块的开发客户端。开发客户端安装后，可单独启动 Metro。

```bash
npm run start -w mobile -- --dev-client
```

修改 API 地址后重启 Metro。修改 Kotlin 模块或原生配置后重新构建开发客户端。使用专注防护时，在应用的防护设置中按需开启对应系统权限。

## 服务端配置

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 连接串，Prisma 迁移和 API 运行时均需使用。 |
| `PORT` | API 监听端口，默认 `4000`。 |
| `JWT_ACCESS_SECRET` | 访问令牌签名密钥。生产环境要求使用长度至少 32 字符的随机值。 |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | 访问令牌和刷新令牌的有效期，分别默认为 `15m` 和 `30d`。 |
| `DEEPSEEK_API_KEY` | 可选，启用 AI 请求所需的服务端密钥。 |
| `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL` | 可选，覆盖 AI 服务地址和模型，由后端读取。 |

生产环境通过部署平台注入数据库凭据、签名密钥和模型密钥。客户端的 `EXPO_PUBLIC_API_URL` 会打包进应用，只填写公开的 HTTPS API 地址。

## API 概览

业务接口统一使用 `/api` 前缀。计划、任务、会话、目标和 AI 接口通过 `Authorization: Bearer <access_token>` 认证。

| 接口 | 用途 |
| --- | --- |
| `GET /health` | 检查服务进程是否可响应。 |
| `/api/auth/*` | 注册、登录、刷新令牌、退出登录和查询当前用户。 |
| `GET /api/plan`、`PUT /api/plan` | 读取和保存专注计划。 |
| `/api/tasks`、`/api/tasks/:id` | 查询、创建、编辑和删除任务。 |
| `PUT /api/tasks/:id/continuation` | 保存任务的下一步和完成标准。 |
| `/api/sessions`、`/api/sessions/:id` | 查询、保存和删除专注记录。 |
| `/api/goals`、`/api/goals/:id` | 查询和管理专注目标。 |
| `POST /api/ai/parse-tasks`、`POST /api/ai/breakdown-task`、`POST /api/ai/next-action` | 解析任务文本、拆分任务和生成下一步建议。 |

## 测试与部署

在完整项目的根目录运行类型检查和独立测试。

```bash
npm run typecheck -w backend
npx tsc --noEmit -p mobile/tsconfig.json
npx tsx --test mobile/tests/domain.test.ts mobile/tests/insights.test.ts mobile/tests/continuation-queue.test.ts backend/tests/sessions.test.ts backend/tests/continuation.test.ts
```

完整项目的真实数据库集成测试位于 `backend/tests/live-integration.test.ts`，需要显式设置 `FOCUS_INTEGRATION=1`，并使用运行在本地 `4000` 端口的 API 和隔离测试库。

后端可通过 [Dockerfile](Dockerfile) 构建镜像，启动时应用数据库迁移。仓库提供 [Render 部署配置](render.yaml)，使用 `/health` 作为服务健康检查路径。
