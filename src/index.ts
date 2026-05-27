import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { google } from "googleapis";
import { OAuth2Client } from "google-auth-library";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

// ─── Paths ────────────────────────────────────────────────────────────────────
const CREDENTIALS_PATH = path.join(__dirname, "..", "credentials.json");
const TOKEN_PATH = path.join(__dirname, "..", "token.json");
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/spreadsheets",
];

// ─── OAuth helpers ────────────────────────────────────────────────────────────
async function getAuthClient(): Promise<OAuth2Client> {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      `credentials.json not found at ${CREDENTIALS_PATH}.\n` +
      `Please follow setup instructions in README.md`
    );
  }

  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  const { client_id, client_secret } =
    credentials.installed || credentials.web;

  const oAuth2Client = new google.auth.OAuth2(
    client_id,
    client_secret,
    "http://localhost:3456"
  );

  if (fs.existsSync(TOKEN_PATH)) {
    const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"));
    oAuth2Client.setCredentials(token);

    oAuth2Client.on("tokens", (tokens) => {
      if (tokens.refresh_token) {
        const existing = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"));
        fs.writeFileSync(
          TOKEN_PATH,
          JSON.stringify({ ...existing, ...tokens }, null, 2)
        );
      }
    });

    return oAuth2Client;
  }

  throw new Error(
    `token.json not found. Run "npm run auth" in C:\\gmail-mcp to authorize, then restart Cursor.`
  );
}

// ─── Email utilities ──────────────────────────────────────────────────────────
const DEFAULT_RESUME_PATH = path.join(
  __dirname,
  "..",
  "..",
  "Portfolio",
  "prabhakar-portfolio",
  "public",
  "Prabhakar_Resume.pdf"
);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bodyToHtml(plainBody: string): string {
  const escaped = escapeHtml(plainBody);
  return escaped.replace(/\n/g, "<br>\n");
}

function encodeHeaderValue(value: string): string {
  if (!/[^\x00-\x7F]/.test(value)) return value;
  return "=?UTF-8?B?" + Buffer.from(value, "utf8").toString("base64") + "?=";
}

function getFooterHtml(): string {
  const portfolioUrl = "https://prabhakar-elavala-portfolio.vercel.app/";
  const linkedinUrl = "https://www.linkedin.com/in/prabhakarelavala";
  const githubUrl = "https://github.com/prabhakar1234pr";
  return `<p>Best,<br>Prabhakar Elavala</p>
<p><a href="${escapeHtml(portfolioUrl)}">Portfolio</a> | <a href="${escapeHtml(linkedinUrl)}">LinkedIn</a> | <a href="${escapeHtml(githubUrl)}">GitHub</a></p>`;
}

function makeRawEmail(
  to: string,
  subject: string,
  body: string,
  from?: string,
  resumePath?: string,
  htmlPath?: string
): string {
  let htmlBody: string;
  if (htmlPath && fs.existsSync(htmlPath)) {
    htmlBody = fs.readFileSync(htmlPath, "utf8");
  } else {
    htmlBody = bodyToHtml(body) + getFooterHtml();
  }
  const boundary =
    "outreach_" + Date.now() + "_" + Math.random().toString(36).slice(2);

  const lines = [
    `From: ${from || "me"}`,
    `To: ${to}`,
    `Subject: ${encodeHeaderValue(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(htmlBody, "utf8").toString("base64"),
  ];

  const attachPath = resumePath || DEFAULT_RESUME_PATH;
  if (fs.existsSync(attachPath)) {
    const pdfBuffer = fs.readFileSync(attachPath);
    const pdfBase64 = pdfBuffer.toString("base64");
    const filename = path.basename(attachPath);
    lines.push("");
    lines.push(`--${boundary}`);
    lines.push(`Content-Type: application/pdf; name="${filename}"`);
    lines.push("Content-Transfer-Encoding: base64");
    lines.push(`Content-Disposition: attachment; filename="${filename}"`);
    lines.push("");
    lines.push(pdfBase64);
  }

  lines.push("");
  lines.push(`--${boundary}--`);

  return Buffer.from(lines.join("\r\n"), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// ─── MCP Server ───────────────────────────────────────────────────────────────
const server = new Server(
  { name: "gmail-mcp", version: "2.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    // ── Gmail ──────────────────────────────────────────────────────────────────
    {
      name: "send_email",
      description: "Send an email via Prabhakar's Gmail account",
      inputSchema: {
        type: "object",
        properties: {
          to: { type: "string", description: "Recipient email address" },
          subject: { type: "string", description: "Email subject line" },
          body: {
            type: "string",
            description: "Plain text email body (footer with Portfolio | LinkedIn | GitHub is added automatically)",
          },
          resume_path: {
            type: "string",
            description: "Optional path to resume PDF. If omitted, uses default path.",
          },
          html_path: {
            type: "string",
            description: "Optional path to HTML file for email body (with footer). Overrides body if provided.",
          },
        },
        required: ["to", "subject", "body"],
      },
    },
    {
      name: "send_bulk_emails",
      description: "Send multiple emails at once. Pass an array of {to, subject, body} objects.",
      inputSchema: {
        type: "object",
        properties: {
          emails: {
            type: "array",
            description: "Array of emails to send",
            items: {
              type: "object",
              properties: {
                to: { type: "string" },
                subject: { type: "string" },
                body: { type: "string" },
              },
              required: ["to", "subject", "body"],
            },
          },
          delay_seconds: {
            type: "number",
            description: "Seconds to wait between each email (default: 3). Helps avoid spam filters.",
            default: 3,
          },
        },
        required: ["emails"],
      },
    },
    {
      name: "list_recent_emails",
      description: "List recent emails in Gmail inbox (for verification)",
      inputSchema: {
        type: "object",
        properties: {
          max_results: {
            type: "number",
            description: "Max number of emails to return (default: 10)",
            default: 10,
          },
          query: {
            type: "string",
            description: "Gmail search query (e.g. 'in:sent' or 'from:recruiter')",
            default: "in:inbox",
          },
        },
      },
    },
    {
      name: "check_sent_emails",
      description: "Check recently sent emails to verify outreach was delivered",
      inputSchema: {
        type: "object",
        properties: {
          max_results: {
            type: "number",
            description: "Number of sent emails to show",
            default: 20,
          },
        },
      },
    },

    // ── Google Drive ───────────────────────────────────────────────────────────
    {
      name: "drive_list_files",
      description: "List files and folders in Google Drive",
      inputSchema: {
        type: "object",
        properties: {
          folder_id: {
            type: "string",
            description: "Folder ID to list contents of. Omit for root ('My Drive').",
          },
          query: {
            type: "string",
            description: "Additional Drive query string (e.g. \"mimeType='application/pdf'\")",
          },
          max_results: {
            type: "number",
            description: "Max number of files to return (default: 20)",
            default: 20,
          },
        },
      },
    },
    {
      name: "drive_search_files",
      description: "Search for files in Google Drive by name or content",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search query. E.g. 'name contains \"resume\"' or 'fullText contains \"budget\"'",
          },
          max_results: {
            type: "number",
            description: "Max results to return (default: 20)",
            default: 20,
          },
        },
        required: ["query"],
      },
    },
    {
      name: "drive_get_file",
      description: "Get metadata and details of a specific Drive file",
      inputSchema: {
        type: "object",
        properties: {
          file_id: {
            type: "string",
            description: "The Drive file ID",
          },
        },
        required: ["file_id"],
      },
    },
    {
      name: "drive_create_folder",
      description: "Create a new folder in Google Drive",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Folder name" },
          parent_id: {
            type: "string",
            description: "Parent folder ID. Omit to create in root.",
          },
        },
        required: ["name"],
      },
    },
    {
      name: "drive_delete_file",
      description: "Move a file or folder to trash in Google Drive",
      inputSchema: {
        type: "object",
        properties: {
          file_id: { type: "string", description: "The Drive file ID to delete" },
        },
        required: ["file_id"],
      },
    },
    {
      name: "drive_share_file",
      description: "Share a Drive file with another user",
      inputSchema: {
        type: "object",
        properties: {
          file_id: { type: "string", description: "The Drive file ID to share" },
          email: { type: "string", description: "Email address to share with" },
          role: {
            type: "string",
            description: "Permission role: 'reader', 'commenter', or 'writer'",
            enum: ["reader", "commenter", "writer"],
            default: "reader",
          },
        },
        required: ["file_id", "email"],
      },
    },
    {
      name: "drive_move_file",
      description: "Move a file to a different folder in Google Drive",
      inputSchema: {
        type: "object",
        properties: {
          file_id: { type: "string", description: "The Drive file ID to move" },
          new_folder_id: { type: "string", description: "The destination folder ID" },
        },
        required: ["file_id", "new_folder_id"],
      },
    },
    {
      name: "drive_rename_file",
      description: "Rename a file or folder in Google Drive",
      inputSchema: {
        type: "object",
        properties: {
          file_id: { type: "string", description: "The Drive file ID" },
          new_name: { type: "string", description: "The new name" },
        },
        required: ["file_id", "new_name"],
      },
    },

    // ── Google Sheets ──────────────────────────────────────────────────────────
    {
      name: "sheets_get_info",
      description: "Get metadata about a Google Spreadsheet (title, list of sheets, row/column counts)",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: {
            type: "string",
            description: "The spreadsheet ID (from the URL: /spreadsheets/d/<ID>/)",
          },
        },
        required: ["spreadsheet_id"],
      },
    },
    {
      name: "sheets_read",
      description: "Read data from a range in a Google Spreadsheet",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          range: {
            type: "string",
            description: "A1 notation range, e.g. 'Sheet1!A1:D10' or 'A1:Z' for the whole sheet",
          },
        },
        required: ["spreadsheet_id", "range"],
      },
    },
    {
      name: "sheets_write",
      description: "Write data to a range in a Google Spreadsheet (overwrites existing data)",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          range: {
            type: "string",
            description: "A1 notation range, e.g. 'Sheet1!A1'",
          },
          values: {
            type: "array",
            description: "2D array of values. Each inner array is a row.",
            items: { type: "array", items: {} },
          },
        },
        required: ["spreadsheet_id", "range", "values"],
      },
    },
    {
      name: "sheets_append_rows",
      description: "Append rows to the end of a Google Spreadsheet sheet",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          sheet_name: {
            type: "string",
            description: "Sheet tab name (default: first sheet)",
            default: "Sheet1",
          },
          values: {
            type: "array",
            description: "2D array of rows to append",
            items: { type: "array", items: {} },
          },
        },
        required: ["spreadsheet_id", "values"],
      },
    },
    {
      name: "sheets_create",
      description: "Create a new Google Spreadsheet",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Title of the new spreadsheet" },
          sheet_names: {
            type: "array",
            description: "Optional list of initial sheet tab names",
            items: { type: "string" },
          },
        },
        required: ["title"],
      },
    },
    {
      name: "sheets_clear_range",
      description: "Clear all data in a range of a Google Spreadsheet",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          range: {
            type: "string",
            description: "A1 notation range to clear, e.g. 'Sheet1!A1:Z100'",
          },
        },
        required: ["spreadsheet_id", "range"],
      },
    },
    {
      name: "sheets_add_sheet",
      description: "Add a new sheet tab to an existing Google Spreadsheet",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          sheet_name: { type: "string", description: "Name for the new sheet tab" },
        },
        required: ["spreadsheet_id", "sheet_name"],
      },
    },
    {
      name: "sheets_delete_rows",
      description: "Delete rows from a sheet in a Google Spreadsheet",
      inputSchema: {
        type: "object",
        properties: {
          spreadsheet_id: { type: "string", description: "The spreadsheet ID" },
          sheet_id: {
            type: "number",
            description: "Numeric sheet ID (from sheets_get_info). Use 0 for the first sheet.",
          },
          start_index: {
            type: "number",
            description: "0-based start row index (inclusive)",
          },
          end_index: {
            type: "number",
            description: "0-based end row index (exclusive). E.g. start=1, end=3 deletes rows 2 and 3.",
          },
        },
        required: ["spreadsheet_id", "sheet_id", "start_index", "end_index"],
      },
    },
  ],
}));

// ─── Tool handlers ─────────────────────────────────────────────────────────────
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const auth = await getAuthClient();
  const gmail = google.gmail({ version: "v1", auth });
  const drive = google.drive({ version: "v3", auth });
  const sheets = google.sheets({ version: "v4", auth });

  switch (request.params.name) {

    // ── Gmail: send_email ────────────────────────────────────────────────────
    case "send_email": {
      const { to, subject, body, resume_path, html_path } = request.params.arguments as {
        to: string; subject: string; body: string; resume_path?: string; html_path?: string;
      };
      const raw = makeRawEmail(to, subject, body || "", undefined, resume_path, html_path);
      await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
      return {
        content: [{ type: "text", text: `✅ Email sent successfully!\n  To: ${to}\n  Subject: ${subject}` }],
      };
    }

    // ── Gmail: send_bulk_emails ──────────────────────────────────────────────
    case "send_bulk_emails": {
      const { emails, delay_seconds = 3, resume_path, html_path } = request.params.arguments as {
        emails: Array<{ to: string; subject: string; body: string; html_path?: string }>;
        delay_seconds?: number; resume_path?: string; html_path?: string;
      };
      const results: string[] = [];
      const errors: string[] = [];
      for (let i = 0; i < emails.length; i++) {
        const { to, subject, body, html_path: emailHtmlPath } = emails[i];
        try {
          const raw = makeRawEmail(to, subject, body || "", undefined, resume_path, emailHtmlPath || html_path);
          await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
          results.push(`✅ [${i + 1}/${emails.length}] Sent to ${to}`);
          if (i < emails.length - 1) {
            await new Promise((r) => setTimeout(r, delay_seconds * 1000));
          }
        } catch (err: any) {
          errors.push(`❌ [${i + 1}/${emails.length}] Failed to send to ${to}: ${err.message}`);
        }
      }
      const summary = [
        `📧 Bulk Send Complete`, `   Sent: ${results.length}/${emails.length}`,
        `   Failed: ${errors.length}`, ``, ...results,
        ...(errors.length > 0 ? ["", "Errors:", ...errors] : []),
      ].join("\n");
      return { content: [{ type: "text", text: summary }] };
    }

    // ── Gmail: list_recent_emails ────────────────────────────────────────────
    case "list_recent_emails": {
      const { max_results = 10, query = "in:inbox" } = request.params.arguments as {
        max_results?: number; query?: string;
      };
      const listRes = await gmail.users.messages.list({ userId: "me", q: query, maxResults: max_results });
      const messages = listRes.data.messages || [];
      const details: string[] = [];
      for (const msg of messages.slice(0, max_results)) {
        const detail = await gmail.users.messages.get({
          userId: "me", id: msg.id!, format: "metadata",
          metadataHeaders: ["From", "To", "Subject", "Date"],
        });
        const headers = detail.data.payload?.headers || [];
        const get = (name: string) => headers.find((h) => h.name === name)?.value || "—";
        details.push(
          `• ${get("Date").substring(0, 16)} | From: ${get("From").substring(0, 40)} | ${get("Subject").substring(0, 50)}`
        );
      }
      return { content: [{ type: "text", text: `📬 Recent emails (query: "${query}"):\n\n${details.join("\n")}` }] };
    }

    // ── Gmail: check_sent_emails ─────────────────────────────────────────────
    case "check_sent_emails": {
      const { max_results = 20 } = request.params.arguments as { max_results?: number };
      const listRes = await gmail.users.messages.list({ userId: "me", q: "in:sent", maxResults: max_results });
      const messages = listRes.data.messages || [];
      const details: string[] = [];
      for (const msg of messages) {
        const detail = await gmail.users.messages.get({
          userId: "me", id: msg.id!, format: "metadata",
          metadataHeaders: ["To", "Subject", "Date"],
        });
        const headers = detail.data.payload?.headers || [];
        const get = (name: string) => headers.find((h) => h.name === name)?.value || "—";
        details.push(
          `✅ ${get("Date").substring(0, 16)} → ${get("To").substring(0, 40)} | ${get("Subject").substring(0, 60)}`
        );
      }
      return { content: [{ type: "text", text: `📤 Recently Sent (${details.length} emails):\n\n${details.join("\n")}` }] };
    }

    // ── Drive: drive_list_files ──────────────────────────────────────────────
    case "drive_list_files": {
      const { folder_id, query, max_results = 20 } = request.params.arguments as {
        folder_id?: string; query?: string; max_results?: number;
      };
      const qParts: string[] = ["trashed = false"];
      if (folder_id) qParts.push(`'${folder_id}' in parents`);
      if (query) qParts.push(query);

      const res = await drive.files.list({
        q: qParts.join(" and "),
        pageSize: max_results,
        fields: "files(id, name, mimeType, modifiedTime, size, webViewLink)",
        orderBy: "modifiedTime desc",
      });
      const files = res.data.files || [];
      if (files.length === 0) return { content: [{ type: "text", text: "📂 No files found." }] };

      const lines = files.map((f) => {
        const type = f.mimeType === "application/vnd.google-apps.folder" ? "📁" : "📄";
        const size = f.size ? ` (${Math.round(Number(f.size) / 1024)}KB)` : "";
        const date = f.modifiedTime ? ` | ${f.modifiedTime.substring(0, 10)}` : "";
        return `${type} ${f.name}${size}${date}\n   ID: ${f.id}\n   Link: ${f.webViewLink || "—"}`;
      });
      return { content: [{ type: "text", text: `📂 Drive Files (${files.length}):\n\n${lines.join("\n\n")}` }] };
    }

    // ── Drive: drive_search_files ────────────────────────────────────────────
    case "drive_search_files": {
      const { query, max_results = 20 } = request.params.arguments as {
        query: string; max_results?: number;
      };
      const res = await drive.files.list({
        q: `${query} and trashed = false`,
        pageSize: max_results,
        fields: "files(id, name, mimeType, modifiedTime, size, webViewLink)",
        orderBy: "modifiedTime desc",
      });
      const files = res.data.files || [];
      if (files.length === 0) return { content: [{ type: "text", text: `🔍 No files found for: "${query}"` }] };

      const lines = files.map((f) => {
        const type = f.mimeType === "application/vnd.google-apps.folder" ? "📁" : "📄";
        return `${type} ${f.name}\n   ID: ${f.id}\n   Type: ${f.mimeType}\n   Link: ${f.webViewLink || "—"}`;
      });
      return { content: [{ type: "text", text: `🔍 Search results for "${query}" (${files.length}):\n\n${lines.join("\n\n")}` }] };
    }

    // ── Drive: drive_get_file ────────────────────────────────────────────────
    case "drive_get_file": {
      const { file_id } = request.params.arguments as { file_id: string };
      const res = await drive.files.get({
        fileId: file_id,
        fields: "id, name, mimeType, size, createdTime, modifiedTime, webViewLink, parents, owners, shared",
      });
      const f = res.data;
      const info = [
        `📄 Name: ${f.name}`,
        `   ID: ${f.id}`,
        `   Type: ${f.mimeType}`,
        `   Size: ${f.size ? Math.round(Number(f.size) / 1024) + "KB" : "—"}`,
        `   Created: ${f.createdTime?.substring(0, 10)}`,
        `   Modified: ${f.modifiedTime?.substring(0, 10)}`,
        `   Shared: ${f.shared ? "Yes" : "No"}`,
        `   Link: ${f.webViewLink || "—"}`,
      ].join("\n");
      return { content: [{ type: "text", text: info }] };
    }

    // ── Drive: drive_create_folder ───────────────────────────────────────────
    case "drive_create_folder": {
      const { name, parent_id } = request.params.arguments as {
        name: string; parent_id?: string;
      };
      const res = await drive.files.create({
        requestBody: {
          name,
          mimeType: "application/vnd.google-apps.folder",
          parents: parent_id ? [parent_id] : undefined,
        },
        fields: "id, name, webViewLink",
      });
      return {
        content: [{
          type: "text",
          text: `✅ Folder created!\n   Name: ${res.data.name}\n   ID: ${res.data.id}\n   Link: ${res.data.webViewLink}`,
        }],
      };
    }

    // ── Drive: drive_delete_file ─────────────────────────────────────────────
    case "drive_delete_file": {
      const { file_id } = request.params.arguments as { file_id: string };
      const meta = await drive.files.get({ fileId: file_id, fields: "name" });
      await drive.files.update({ fileId: file_id, requestBody: { trashed: true } });
      return { content: [{ type: "text", text: `🗑️ Moved to trash: "${meta.data.name}" (ID: ${file_id})` }] };
    }

    // ── Drive: drive_share_file ──────────────────────────────────────────────
    case "drive_share_file": {
      const { file_id, email, role = "reader" } = request.params.arguments as {
        file_id: string; email: string; role?: string;
      };
      await drive.permissions.create({
        fileId: file_id,
        requestBody: { type: "user", role, emailAddress: email },
        sendNotificationEmail: true,
      });
      const meta = await drive.files.get({ fileId: file_id, fields: "name, webViewLink" });
      return {
        content: [{
          type: "text",
          text: `✅ Shared "${meta.data.name}" with ${email} as ${role}.\n   Link: ${meta.data.webViewLink}`,
        }],
      };
    }

    // ── Drive: drive_move_file ───────────────────────────────────────────────
    case "drive_move_file": {
      const { file_id, new_folder_id } = request.params.arguments as {
        file_id: string; new_folder_id: string;
      };
      const meta = await drive.files.get({ fileId: file_id, fields: "name, parents" });
      const prevParents = (meta.data.parents || []).join(",");
      await drive.files.update({
        fileId: file_id,
        addParents: new_folder_id,
        removeParents: prevParents,
        fields: "id, name, parents",
      });
      return { content: [{ type: "text", text: `✅ Moved "${meta.data.name}" to folder ID: ${new_folder_id}` }] };
    }

    // ── Drive: drive_rename_file ─────────────────────────────────────────────
    case "drive_rename_file": {
      const { file_id, new_name } = request.params.arguments as {
        file_id: string; new_name: string;
      };
      const old = await drive.files.get({ fileId: file_id, fields: "name" });
      await drive.files.update({ fileId: file_id, requestBody: { name: new_name } });
      return { content: [{ type: "text", text: `✅ Renamed "${old.data.name}" → "${new_name}"` }] };
    }

    // ── Sheets: sheets_get_info ──────────────────────────────────────────────
    case "sheets_get_info": {
      const { spreadsheet_id } = request.params.arguments as { spreadsheet_id: string };
      const res = await sheets.spreadsheets.get({
        spreadsheetId: spreadsheet_id,
        fields: "spreadsheetId, properties.title, sheets(properties(sheetId,title,gridProperties))",
      });
      const sp = res.data;
      const sheetLines = (sp.sheets || []).map((s) => {
        const p = s.properties!;
        return `  • ${p.title} (ID: ${p.sheetId}, rows: ${p.gridProperties?.rowCount}, cols: ${p.gridProperties?.columnCount})`;
      });
      const info = [
        `📊 Spreadsheet: ${sp.properties?.title}`,
        `   ID: ${sp.spreadsheetId}`,
        `   URL: https://docs.google.com/spreadsheets/d/${sp.spreadsheetId}/`,
        `   Sheets (${sheetLines.length}):`,
        ...sheetLines,
      ].join("\n");
      return { content: [{ type: "text", text: info }] };
    }

    // ── Sheets: sheets_read ──────────────────────────────────────────────────
    case "sheets_read": {
      const { spreadsheet_id, range } = request.params.arguments as {
        spreadsheet_id: string; range: string;
      };
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: spreadsheet_id, range,
      });
      const values = res.data.values || [];
      if (values.length === 0) return { content: [{ type: "text", text: `📋 Range "${range}" is empty.` }] };

      const table = values.map((row) => row.join("\t")).join("\n");
      return {
        content: [{
          type: "text",
          text: `📋 Data from "${range}" (${values.length} rows × ${values[0].length} cols):\n\n${table}`,
        }],
      };
    }

    // ── Sheets: sheets_write ─────────────────────────────────────────────────
    case "sheets_write": {
      const { spreadsheet_id, range, values } = request.params.arguments as {
        spreadsheet_id: string; range: string; values: any[][];
      };
      const res = await sheets.spreadsheets.values.update({
        spreadsheetId: spreadsheet_id, range,
        valueInputOption: "USER_ENTERED",
        requestBody: { values },
      });
      return {
        content: [{
          type: "text",
          text: `✅ Written ${res.data.updatedRows} rows × ${res.data.updatedColumns} cols to "${range}".`,
        }],
      };
    }

    // ── Sheets: sheets_append_rows ───────────────────────────────────────────
    case "sheets_append_rows": {
      const { spreadsheet_id, sheet_name = "Sheet1", values } = request.params.arguments as {
        spreadsheet_id: string; sheet_name?: string; values: any[][];
      };
      const res = await sheets.spreadsheets.values.append({
        spreadsheetId: spreadsheet_id,
        range: sheet_name,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values },
      });
      return {
        content: [{
          type: "text",
          text: `✅ Appended ${values.length} row(s) to "${sheet_name}".\n   Updated range: ${res.data.updates?.updatedRange}`,
        }],
      };
    }

    // ── Sheets: sheets_create ────────────────────────────────────────────────
    case "sheets_create": {
      const { title, sheet_names } = request.params.arguments as {
        title: string; sheet_names?: string[];
      };
      const res = await sheets.spreadsheets.create({
        requestBody: {
          properties: { title },
          ...(sheet_names && sheet_names.length > 0
            ? { sheets: sheet_names.map((name) => ({ properties: { title: name } })) }
            : {}),
        },
      });
      return {
        content: [{
          type: "text",
          text: `✅ Spreadsheet created!\n   Title: ${res.data.properties?.title}\n   ID: ${res.data.spreadsheetId}\n   URL: https://docs.google.com/spreadsheets/d/${res.data.spreadsheetId}/`,
        }],
      };
    }

    // ── Sheets: sheets_clear_range ───────────────────────────────────────────
    case "sheets_clear_range": {
      const { spreadsheet_id, range } = request.params.arguments as {
        spreadsheet_id: string; range: string;
      };
      await sheets.spreadsheets.values.clear({ spreadsheetId: spreadsheet_id, range });
      return { content: [{ type: "text", text: `✅ Cleared range "${range}".` }] };
    }

    // ── Sheets: sheets_add_sheet ─────────────────────────────────────────────
    case "sheets_add_sheet": {
      const { spreadsheet_id, sheet_name } = request.params.arguments as {
        spreadsheet_id: string; sheet_name: string;
      };
      const res = await sheets.spreadsheets.batchUpdate({
        spreadsheetId: spreadsheet_id,
        requestBody: {
          requests: [{ addSheet: { properties: { title: sheet_name } } }],
        },
      });
      const added = res.data.replies?.[0]?.addSheet?.properties;
      return {
        content: [{
          type: "text",
          text: `✅ Sheet tab "${added?.title}" added (ID: ${added?.sheetId}).`,
        }],
      };
    }

    // ── Sheets: sheets_delete_rows ───────────────────────────────────────────
    case "sheets_delete_rows": {
      const { spreadsheet_id, sheet_id, start_index, end_index } = request.params.arguments as {
        spreadsheet_id: string; sheet_id: number; start_index: number; end_index: number;
      };
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: spreadsheet_id,
        requestBody: {
          requests: [{
            deleteDimension: {
              range: {
                sheetId: sheet_id,
                dimension: "ROWS",
                startIndex: start_index,
                endIndex: end_index,
              },
            },
          }],
        },
      });
      return {
        content: [{
          type: "text",
          text: `✅ Deleted rows ${start_index + 1}–${end_index} from sheet ID ${sheet_id}.`,
        }],
      };
    }

    default:
      throw new Error(`Unknown tool: ${request.params.name}`);
  }
});

// ─── Start ─────────────────────────────────────────────────────────────────────
async function main() {
  console.error("🚀 Gmail + Drive + Sheets MCP Server starting...");
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("✅ MCP Server running — Gmail, Drive & Sheets connected");
}

main().catch(console.error);
