# Deploy to SmarterASP.NET (Windows / IIS)

The app runs on Windows hosting through IIS **HttpPlatformHandler** (IIS starts `node server.js`). You build on your PC, upload one
folder by FTP, and add a settings file on the server.

Files used: `iis/server.js`, `iis/web.config`, `scripts/pack-iis.mjs` (`npm run build:iis`).

---

## 1. Control panel (once)

1. **Site:** create a website (e.g. `carelink`) and turn on **SSL** for its address.
2. **Node.js:** site → **More Functions → Node.js** → **Enable Node.JS** → **Save**. Do this **before** uploading
   (enabling may write its own `web.config`; ours replaces it in step 4).
3. **MySQL:** **Databases → MySQL → Add**. Note the **server name** (e.g. `mysql1234.site4now.net`),
   the **database name** and the **user**; keep the password safe.
4. **FTP:** an FTP user whose folder is the site folder (e.g. `/carelink`).

## 2. Database (from your PC)

**A. Fresh system**

```powershell
mysql -h mysql1234.site4now.net -u DB_USER -p DB_NAME < database\care_booking_schema.sql
$env:DATABASE_URL="mysql://DB_USER:PASSWORD@mysql1234.site4now.net:3306/DB_NAME"
npm run create-user -- --email admin@company.lk --name "System Admin" --password "Strong@Pass1"
Remove-Item Env:DATABASE_URL
```

No `mysql` command on your PC? Import `database\care_booking_schema.sql` with the panel's **phpMyAdmin → Import**.

**B. Copy your current data**

```powershell
mysqldump -u root -p care_booking > carelink.sql
mysql -h mysql1234.site4now.net -u DB_USER -p DB_NAME < carelink.sql
```

## 3. Build (on your PC, in the project folder)

```powershell
npm run build:iis
```

This makes the folder **`deploy-iis\`** (about 40 MB, ~2,400 files).

## 4. Upload (FileZilla)

1. Connect with the site's FTP user (host `win8174.site4now.net`, port 21, explicit TLS).
2. Open the **site folder** on the right (e.g. `/carelink`). Delete the host's placeholder files (`default.aspx`, `index.html`, `hostingstart.html`) if there are any.
3. On the left open `deploy-iis\`, select **everything inside it** (including the hidden `.next` folder:
   FileZilla → **Server → Force showing hidden files**) and upload.

## 5. Settings file on the server

Copy `deploy-iis\.env.local.example` to **`.env.local`**, fill it in, and upload it to the site folder:

```
DATABASE_URL=mysql://DB_USER:PASSWORD@mysql1234.site4now.net:3306/DB_NAME
SESSION_SECRET=<64 random characters>
```

Password with special characters: `@` → `%40`, `#` → `%23`, `:` → `%3A`, `/` → `%2F`.
New secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 6. Open the site

`https://<site address>/login` — the first visit takes ~10–20 seconds while Node starts.

**Problems?**
- Logs: the `logs` folder in the site folder (download the newest `node_*.log`).
- "HTTP Error 502.5 / 500" and no log: Node.js isn't enabled for the site (step 1.2), or upload `web.config` again.
- The log shows the server's Node version. It must be **20 or newer**; if it's older, ask SmarterASP support to switch the site to Node 22.
- Login does nothing: open the site with **https://** (the cookie is secure-only).
- Restart: panel → site → **Recycle**.

## Updating later

1. `npm run build:iis` on your PC.
2. If there are new database migrations: `$env:DATABASE_URL="mysql://…"` then `npm run db:migrate -- --apply`.
3. Upload `deploy-iis\` again (overwrite). Don't overwrite `.env.local` on the server.
   Then press **Recycle** on the site so the new version starts.
