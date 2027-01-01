# CareerOS 2.0 — VS Code Companion Extension

Automatically connects your VS Code workspaces to your existing CareerOS platform — no scripts inside your projects, no manual daily coding logs.

## Setup (One-Time)
1. In CareerOS, open **Development Activity → VS Code Connection** and click **Generate Tracker Token** (copy the `cos_trk_...` token).
2. In VS Code, build the extension:
   ```bash
   cd vscode-extension
   npm install
   npm run build
   ```
   Press **F5** (Run Extension) or package with `npm run package` and install the `.vsix`.
3. In VS Code Settings, set **`careeros.apiBaseUrl`** to your CareerOS server URL (e.g. `https://your-careeros-host.run.app`).
4. Open Command Palette (`Ctrl+Shift+P`) → run **`CareerOS: Set Tracker Token`** and paste your token (stored encrypted in VS Code SecretStorage).

## Commands
- `CareerOS: Set Tracker Token`
- `CareerOS: Pause Tracking` / `CareerOS: Resume Tracking`
- `CareerOS: Sync Now`
- `CareerOS: Run Consent-Gated AI Code Analysis`

## Privacy & Security
- Never tracks `.env*`, SSH keys, `.pem`/`.key`, `credentials.json`, or `node_modules/`.
- Redacts API keys, tokens, private keys, and database URLs before upload.
- Never sends source code unless you both enable AI consent in CareerOS and approve the modal prompt in VS Code.
- Queues events offline and prevents duplicates using idempotent `eventUid` keys.
