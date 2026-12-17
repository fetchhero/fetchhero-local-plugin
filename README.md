# FetchHero Local Plugin

Connect AI desktop and coding assistants on macOS to your locally indexed **FetchHero** document library over a read-only localhost Model Context Protocol (MCP) bridge.

FetchHero indexes PDFs, Office documents, spreadsheets, images (via on-device OCR), Markdown, and text files directly on your Mac. This plugin contains only a lightweight, zero-dependency stdio bridge (`bridge.mjs`), workflow skills, and manifest files—all indexing, OCR, embeddings, and vector search stay inside the FetchHero macOS application.

## Requirements

- **macOS (Apple silicon)** running the [FetchHero](https://fetchhero.ai) app.
- **Node.js 18+** (or Claude Desktop's built-in Node.js runtime for `.mcpb`).
- **Allow local MCP connections** enabled in FetchHero (**Settings → AI Assistants**) with a per-client token issued for your assistant.

## Included Read-Only Tools

| Tool | Purpose |
| --- | --- |
| `search` | Search ranked passages across authorized local documents. |
| `search_document` | Search passages inside one indexed document using its `document_id`. |
| `get_context` | Read an anchor chunk and up to 10 neighboring chunks before/after in document order. |
| `first` | Read the opening indexed chunks of an authorized document in document order. |
| `get_index_status` | Inspect aggregate indexing health, activity, and coverage without exposing paths. |

## Installation

### Claude Desktop Chat (one-click `.mcpb`)

Download `fetchhero-claude-desktop.mcpb` from [Releases](https://github.com/fetchhero/fetchhero-local-plugin/releases), double-click it to open Claude Desktop's extension installer, and enter the client token generated in FetchHero Settings.

### Claude Code & Local Cowork

Add this repository as a marketplace in Claude (**Customize → Plugins → Add → Add marketplace → `fetchhero/fetchhero-local-plugin`**) or install via Claude Code, then configure your FetchHero token when prompted.

### ChatGPT Desktop (Work / Codex) & Codex CLI

Register the marketplace and restart ChatGPT Desktop:

```bash
codex plugin marketplace add fetchhero/fetchhero-local-plugin
```

Then install **FetchHero** from the **Plugins** panel in ChatGPT Desktop for local Work or Codex threads.

### Grok Build

Grok Build automatically supports both the root `plugin.json` and `.claude-plugin/` marketplace manifests. Open `/plugins` in Grok Build to browse and install from this repository.

### Gemini CLI

Install the extension directly from GitHub and enter your FetchHero token when prompted (stored in your OS keychain):

```bash
gemini extensions install https://github.com/fetchhero/fetchhero-local-plugin
```

## Data and Privacy

This plugin communicates strictly with your locally running FetchHero app at `http://127.0.0.1:8765/mcp` and never connects to remote FetchHero servers or uploads your documents itself. When an assistant calls a FetchHero retrieval tool, the returned chunk text, filename, local file path, and page number (if available) are passed to your connected AI assistant and may be sent to that assistant's model provider according to its privacy policy.

## Development & Verification

Run the zero-dependency test suite locally with Node.js:

```bash
node --test
```

## Support

- Website: [https://fetchhero.ai](https://fetchhero.ai)
- Support: [support@fetchhero.ai](mailto:support@fetchhero.ai)
- Issues: [GitHub Issues](https://github.com/fetchhero/fetchhero-local-plugin/issues)
