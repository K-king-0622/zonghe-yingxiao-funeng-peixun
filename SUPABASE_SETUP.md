# 云端储存启用说明

网站目前使用 Supabase 免费方案提供账号登录和云端数据库，网站本身仍托管在 GitHub Pages。

## 创建数据库

1. 在 Supabase 创建一个项目，并在项目的 SQL Editor 中执行 [`supabase/schema.sql`](supabase/schema.sql)。
2. 在项目设置中找到 **Project URL** 和公开的 **Publishable key**（旧项目可能显示 `anon` key）。不要使用或分享 `service_role` / secret key。
3. 打开网站，点击“云端同步”，填写 Project URL 和公开 key，点“保存连接配置”。这些连接信息会保存在当前浏览器。
4. 输入邮箱和至少 8 位密码创建账号。若项目启用了邮箱确认，先点 Supabase 发来的确认邮件，再回来登录。
5. 首次登录时，网站会显示本机数据和云端数据数量。确认后点“上传本机数据并启用同步”，即可把当前浏览器已有的培训数据迁移到云端。若云端已有数据，必须明确选择使用云端数据或由本机数据覆盖云端。
6. 其他设备登录同一账号即可读取云端数据。首次在另一台设备使用时，也要填写一次相同的 Project URL 和公开 key；账号登录会在浏览器中保持。

## 安全与冲突处理

- 表启用了 Row Level Security（RLS），每个账号只能读取和修改 `user_id` 等于自己账号 ID 的一行数据。
- 网页中的 publishable / anon key 是公开客户端密钥。数据库策略才负责保护数据；不要把 `service_role` 或 secret key 放进网页。
- 本机修改会先写入浏览器，再延迟保存到云端。每次覆盖本机内容前都会在浏览器 `localStorage` 中留存一份 `training_swimlane_v4_precloud_*` 备份。
- 若两台设备同时编辑，旧版本提交会被数据库 revision 检查拦截，网站会要求选择版本，避免静默覆盖。
- 免费方案的配额及暂停规则以 Supabase 当前定价页为准。

## 让所有设备自动填好连接信息

可将 Project URL 和公开 Publishable / anon key 写入 `index.html` 中 `DEFAULT_SUPABASE_CONFIG` 的 `url` 和 `anonKey` 字段，再发布到 GitHub Pages。该配置可公开，访问控制仍由登录和 RLS 提供。这样新设备不用重复填写连接信息。
