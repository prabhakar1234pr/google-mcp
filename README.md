# 🔧 Google MCP Server

> A single **Model Context Protocol (MCP)** server that gives Claude full control over **Gmail**, **Google Drive**, and **Google Sheets** — all from one local process.

---

## ✨ What You Can Do

Once connected, just tell Claude:

> *"Send cold emails to all 40 recruiters with a 5-second delay"*
> *"Create a folder called 'Job Applications' in my Drive"*
> *"Read the Data tab from my spreadsheet and summarise it"*
> *"Append today's interview results to my tracking sheet"*

Claude handles everything — authenticated, local, and private.

---

## 🛠️ Tools Available

### 📧 Gmail (4 tools)

| Tool | Description |
|------|-------------|
| `send_email` | Send a single email with optional PDF attachment |
| `send_bulk_emails` | Send multiple emails with a delay between each |
| `list_recent_emails` | Search and list emails from your inbox |
| `check_sent_emails` | Verify recently sent outreach emails |

### 📁 Google Drive (8 tools)

| Tool | Description |
|------|-------------|
| `drive_list_files` | List files/folders, optionally inside a specific folder |
| `drive_search_files` | Search files by name or content |
| `drive_get_file` | Get detailed metadata for any file |
| `drive_create_folder` | Create a new folder (nested or in root) |
| `drive_delete_file` | Move a file to trash |
| `drive_share_file` | Share a file with another user (reader/commenter/writer) |
| `drive_move_file` | Move a file to a different folder |
| `drive_rename_file` | Rename any file or folder |

### 📊 Google Sheets (8 tools)

| Tool | Description |
|------|-------------|
| `sheets_get_info` | Get spreadsheet title, all sheet tabs, row/column counts |
| `sheets_read` | Read data from any range (A1 notation) |
| `sheets_write` | Write/overwrite data to a range |
| `sheets_append_rows` | Append new rows to the bottom of a sheet |
| `sheets_create` | Create a new spreadsheet with optional tab names |
| `sheets_clear_range` | Clear all data from a range |
| `sheets_add_sheet` | Add a new sheet tab to an existing spreadsheet |
| `sheets_delete_rows` | Delete specific rows from a sheet |

---

## 📋 Prerequisites

- **Node.js 18+** → https://nodejs.org (download LTS)
- **Claude Desktop** or **Cursor** with MCP support
- A **Google Cloud project** with Gmail, Drive, and Sheets APIs enabled

```powershell
node --version    # should show v18+
npm --version     # should show 9+
```

---

## 🚀 Setup Guide

### Step 1 — Clone the repo

```powershell
git clone https://github.com/prabhakar1234pr/google-mcp.git
cd google-mcp
npm install
npm run build
```

---

### Step 2 — Create a Google Cloud Project

1. Go to → **https://console.cloud.google.com**
2. Click **"Select a project"** → **"New Project"**
3. Name it `google-mcp` → click **Create**
4. Note your **Project ID** (you'll need it later)

---

### Step 3 — Enable the APIs

In the left menu → **"APIs & Services"** → **"Library"** — search and enable each:

- ✅ **Gmail API**
- ✅ **Google Drive API**
- ✅ **Google Sheets API**

---

### Step 4 — Configure OAuth Consent Screen

1. Go to **"APIs & Services"** → **"OAuth consent screen"**
2. User Type: **External** → click **Create**
3. Fill in:
   - App name: `Google MCP`
   - Support email: your Gmail address
   - Developer contact: your Gmail address
4. Click **Save and Continue** through Scopes and Test Users steps
5. On **Test Users** — add your own Gmail as a test user
6. Click **Back to Dashboard**

---

### Step 5 — Create OAuth Credentials

1. Go to **"APIs & Services"** → **"Credentials"**
2. Click **"+ CREATE CREDENTIALS"** → **"OAuth client ID"**
3. Application type: **Web application**
4. Name: `Google MCP Client`
5. Under **Authorized redirect URIs** → click **"+ ADD URI"**
   - Add: `http://localhost:3456`
6. Click **Create**
7. Click **"DOWNLOAD JSON"** → save as **`credentials.json`**
8. Place `credentials.json` in the root of this project folder

---

### Step 6 — Add API Keys to `.env`

Create a `.env` file in the project root:

```env
google_drive_api_key = "YOUR_DRIVE_API_KEY"
google_sheets_api_key = "YOUR_SHEETS_API_KEY"
```

To get API keys:
1. Go to **"APIs & Services"** → **"Credentials"**
2. Click **"+ CREATE CREDENTIALS"** → **"API key"**
3. Optionally restrict the key to Drive or Sheets API only

> **Note:** The MCP server uses **OAuth2** for all authenticated operations (accessing your private files). The API keys are loaded as a supplemental configuration.

---

### Step 7 — Authorize (First Time)

Run the auth script — it will open a browser for Google sign-in:

```powershell
npm run auth
```

- A browser window opens → sign in with your Google account
- Click **Allow** to grant access to Gmail, Drive, and Sheets
- Browser shows ✅ success → return to terminal
- A `token.json` is saved automatically

> If you ever see `invalid_grant`, just run `npm run auth` again to refresh.

---

### Step 8 — Configure Claude Desktop

Open your Claude Desktop config file:

```
C:\Users\<your-username>\AppData\Roaming\Claude\claude_desktop_config.json
```

Add the MCP server entry:

```json
{
  "mcpServers": {
    "gmail": {
      "command": "node",
      "args": [
        "C:\\path\\to\\google-mcp\\build\\index.js"
      ]
    }
  }
}
```

> ⚠️ Use double backslashes `\\` in Windows paths.

**For Cursor** — add the same block to your MCP settings in Cursor's config panel.

---

### Step 9 — Restart & Connect

1. **Fully quit** Claude Desktop (check the system tray) and relaunch
2. Start a new chat — look for the 🔨 hammer icon (MCP tools connected)
3. Test it:
   ```
   List my recent Gmail emails
   ```

---

## 📁 Project Structure

```
google-mcp/
├── src/
│   ├── index.ts          ← Main MCP server (Gmail + Drive + Sheets)
│   └── auth.ts           ← Standalone OAuth authorization script
├── build/
│   ├── index.js          ← Compiled server (generated by npm run build)
│   └── auth.js           ← Compiled auth script
├── .env                  ← API keys (create this — not committed to git)
├── credentials.json      ← OAuth credentials (create this — not committed)
├── token.json            ← OAuth token (auto-generated — not committed)
├── package.json
├── tsconfig.json
└── README.md
```

---

## 💬 Example Claude Commands

### Gmail
```
Send a cold email to recruiter@company.com about the ML Engineer role.
Subject: ML Engineer Application — Prabhakar Elavala

Send bulk emails to all 40 recruiters with a 5-second delay between each.

Check my sent folder to confirm the last 20 outreach emails were delivered.

Show me inbox emails from recruiters in the last 7 days.
```

### Google Drive
```
List all files in my Drive.

Search for files with "resume" in the name.

Create a folder called "Job Applications 2026" in my Drive.

Share the file with ID <file_id> with recruiter@company.com as a viewer.

Move the file <file_id> to folder <folder_id>.
```

### Google Sheets
```
Read all data from Sheet1 of spreadsheet <id>.

Create a new spreadsheet called "Job Tracker 2026" with tabs: Applications, Interviews, Offers.

Append a new row to my tracker: ["Company X", "Applied", "2026-05-26"].

Get info about spreadsheet <id> — show me all sheet tabs and dimensions.

Clear all data in the range Sheet1!A2:Z100.
```

---

## 🔒 Security

| File | Git | Notes |
|------|-----|-------|
| `credentials.json` | ❌ Ignored | Your OAuth client secret — never commit |
| `token.json` | ❌ Ignored | Your personal access token — never commit |
| `.env` | ❌ Ignored | Your API keys — never commit |
| `build/` | ❌ Ignored | Generated files — not needed in git |
| `node_modules/` | ❌ Ignored | Dependencies — reinstall with `npm install` |

- All Google access is **OAuth2-based** — you can revoke anytime at https://myaccount.google.com/permissions
- The server runs **100% locally** on your machine — no data is sent to third parties
- Scopes granted: Gmail send/read/compose, Drive full access, Sheets full access

---

## 🔧 Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Compile TypeScript → `build/` |
| `npm run auth` | Run OAuth flow to generate/refresh `token.json` |
| `npm start` | Start the MCP server manually |

---

## 🐛 Troubleshooting

| Problem | Fix |
|---------|-----|
| `Cannot find module` | Run `npm run build` |
| `credentials.json not found` | Download from Google Cloud Console and place in project root |
| `invalid_grant` | Run `npm run auth` to get a fresh token |
| `No 🔨 hammer icon` | Fully quit Claude Desktop (system tray) and relaunch |
| `Port 3456 in use` | Close conflicting app or change the port in `src/auth.ts` |
| `invalid_client` | Re-download `credentials.json` from Google Cloud Console |
| `400 Bad Request` on Sheets | Ensure the spreadsheet ID is correct and you have access |
| Drive returns empty results | Check that the folder ID is correct; use `drive_list_files` without a folder ID to see root |

---

## 🗺️ Roadmap

- [ ] Upload files to Google Drive
- [ ] Read file content (Google Docs, text files)
- [ ] Google Sheets: conditional formatting
- [ ] Gmail: read/reply to specific threads
- [ ] Google Calendar integration

---

## 👤 Author

**Prabhakar Elavala**
[Portfolio](https://prabhakar-elavala-portfolio.vercel.app/) · [LinkedIn](https://www.linkedin.com/in/prabhakarelavala) · [GitHub](https://github.com/prabhakar1234pr)

---

*Built with the [Model Context Protocol SDK](https://github.com/modelcontextprotocol/typescript-sdk) and [Google APIs Node.js Client](https://github.com/googleapis/google-api-nodejs-client)*
