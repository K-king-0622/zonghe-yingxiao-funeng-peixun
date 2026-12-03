# 云端储存启用说明

网站使用 Supabase 免费方案提供账号登录和云端数据库，网页由 GitHub Pages 托管。

## 项目配置

- 数据库表和 RLS 策略定义在 [`supabase/schema.sql`](supabase/schema.sql)，已在 Supabase 项目中执行。
- `public.training_data` 已暴露给 Data API；已启用 RLS，并配置为每个登录账号只访问自己的数据。
- `index.html` 已内置项目 URL 和公开 Publishable key。该键可出现在公开网页中；不要使用 `service_role` 或 secret key。
- Supabase Authentication 的 Site URL 和 Redirect URL 已设置为本 GitHub Pages 网址。

## 使用云端同步

1. 打开 GitHub Pages 网站，点击“云端同步”。
2. 输入邮箱和至少 8 位密码创建账号。若 Supabase 要求邮箱确认，先点击确认邮件，再回来登录。
3. 首次登录时，网站会显示本机数据和云端数据数量。确认后点“上传本机数据并启用同步”，把当前浏览器已有的培训数据迁移到云端。若云端已有数据，页面会要求选择使用云端数据或由本机数据覆盖云端。
4. 其他设备打开同一网站并登录相同账号即可读取云端数据。每个浏览器首次登录时，本机数据与云端数据仍需按页面提示选择来源。

## 安全与冲突处理

- 数据表启用了 Row Level Security（RLS），每个账号只能读取和修改 `user_id` 等于自己账号 ID 的一行数据。
- 本机修改会先写入浏览器，再延迟保存到云端。覆盖本机内容前会在浏览器 `localStorage` 留一份 `training_swimlane_v4_precloud_*` 备份。
- 若两台设备同时编辑，数据库 revision 检查会拦截旧版本提交，并要求重新选择版本。
- 免费方案的配额及暂停规则以 Supabase 当前定价页为准。
