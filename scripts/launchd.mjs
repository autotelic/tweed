#!/usr/bin/env node
/*
 * Emits a launchd plist that keeps `tweed serve` alive across logins.
 *
 *   node scripts/launchd.mjs > ~/Library/LaunchAgents/dev.tweed.bridge.plist
 *   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.tweed.bridge.plist
 *
 * Bun's path is resolved now, because launchd's PATH is not a login shell's.
 */
import { execFileSync } from "node:child_process"
import { homedir } from "node:os"
import { join } from "node:path"

const repo = new URL("..", import.meta.url).pathname.replace(/\/$/, "")
const bun = execFileSync("which", ["bun"]).toString().trim()
const home = homedir()
const log = join(home, ".tweed", "logs", "bridge.log")

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.tweed.bridge</string>
  <key>ProgramArguments</key>
  <array>
    <string>${bun}</string>
    <string>${join(repo, "src", "cli.ts")}</string>
    <string>serve</string>
  </array>
  <key>WorkingDirectory</key><string>${repo}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${join(home, ".bun", "bin")}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${join(home, ".nvm", "versions", "node", "v24.19.0", "bin")}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict>
</plist>
`

process.stdout.write(plist)
