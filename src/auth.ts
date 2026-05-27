/**
 * Standalone script to generate token.json.
 * Run: npm run auth
 * Use this when token.json is missing or invalid (e.g. after invalid_grant).
 */

import { google } from "googleapis";
import fs from "fs";
import path from "path";
import { createServer } from "http";
import { fileURLToPath } from "url";
import open from "open";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CREDENTIALS_PATH = path.join(__dirname, "..", "credentials.json");
const TOKEN_PATH = path.join(__dirname, "..", "token.json");
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/spreadsheets",
];

async function main() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    console.error(`\n❌ credentials.json not found at ${CREDENTIALS_PATH}`);
    process.exit(1);
  }

  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  const { client_id, client_secret } = credentials.installed || credentials.web;

  const oAuth2Client = new google.auth.OAuth2(
    client_id,
    client_secret,
    "http://localhost:3456"
  );

  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });

  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  Gmail MCP: Authorization");
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  Opening browser for Google OAuth...");
  console.log("═══════════════════════════════════════════════════════════\n");

  await open(authUrl);

  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url!, "http://localhost:3456");
      const code = url.searchParams.get("code");
      if (code) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(`
          <html><body style="font-family:Arial;text-align:center;padding:50px">
            <h2 style="color:#1565C0">✅ Gmail MCP Authorized!</h2>
            <p>You can close this tab. Return to the terminal.</p>
          </body></html>
        `);
        server.close();
        resolve(code);
      } else {
        res.writeHead(400);
        res.end("No code found");
        reject(new Error("No auth code"));
      }
    });
    server.listen(3456, () => {
      console.log("  Waiting for OAuth callback on http://localhost:3456 ...");
    });
    setTimeout(() => reject(new Error("Auth timeout after 5 minutes")), 300000);
  });

  const { tokens } = await oAuth2Client.getToken(code);
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));

  console.log("\n✅ Token saved to token.json");
  console.log("   Restart Cursor and the Gmail MCP will work.\n");
}

main().catch((err) => {
  console.error("\n❌ Auth failed:", err.message);
  process.exit(1);
});
