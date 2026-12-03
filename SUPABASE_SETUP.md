# 共享工作台储存部署

工作台使用 GitHub Pages 免费托管网页，使用 Supabase Edge Function 和 Postgres 保存一份共享数据。进入方式是回答维护者设置的问题；所有答对的人都会获得 8 小时访问凭证，并能共同编辑同一份工作台。网页里不包含正确答案或 Supabase 服务端密钥。

## 1. 初始化共享数据库

在 Supabase 项目 `ljorpprwkgxnwyroebrh` 的 SQL Editor 中执行 [`supabase/schema.sql`](supabase/schema.sql)。这会建立一条空白共享工作台记录、答题频率限制表和短期访问令牌摘要表。原来的 `training_data` 表不会被删除或清空。

新共享数据初始包含空品牌、空车型和空事项；工作台打开后会使用共享记录覆盖本机旧内容。本机旧内容会先备份到浏览器 `localStorage`。

## 2. 设置进入问题和答案

在 Supabase Dashboard 打开 **Edge Functions → Secrets**，添加以下服务端密钥：

- `WORKBENCH_QUESTION`：展示给访问者的问题。使用 `base64:` 前缀加 UTF-8 Base64 文本，避免控制台对中文环境变量的编码差异。
- `WORKBENCH_ANSWER`：正确答案。比较时会忽略首尾空格和英文字母大小写。
- `WORKBENCH_TOKEN_SECRET`：至少 32 个字符的随机密钥，用于生成答题限流所用的地址摘要。

不要把答案或令牌密钥写进 `index.html`、GitHub 仓库或网页配置。答题接口对每个网络地址限制为 15 分钟最多 10 次尝试。

## 3. 创建并部署 Edge Function

在仓库根目录安装/登录 Supabase CLI 后，将项目链接到 `ljorpprwkgxnwyroebrh`：

```sh
supabase login
supabase link --project-ref ljorpprwkgxnwyroebrh
supabase functions deploy workbench
```

函数配置在 [`supabase/config.toml`](supabase/config.toml)，它关闭 Supabase 默认 JWT 网关校验，因为网页用问题答案换取短期访问凭证。凭证由服务端随机生成，数据库只保存其 SHA-256 摘要，并在 8 小时后失效；只有函数使用 Supabase Secret/Service Role key 访问数据库，浏览器只能调用函数。

## 4. 验证网页

部署函数并配置三个密钥后，打开 GitHub Pages 网页。进入页会从服务端获取问题；答对后读取共享数据。编辑并保存一项，再从另一台设备答题进入，确认两边显示同一份数据。

修改会在本机保存后延迟约 0.65 秒同步。每次云端写入都会检查 revision。若两个人同时保存，旧版本写入会被拒绝，页面会提示刷新前导出本机改动，再载入云端最新版。

## 已有数据

数据库里的旧 `training_data` 表及其记录被保留，供需要时回查。新共享工作台从空白记录开始，不会自动导入任何旧账号数据。
