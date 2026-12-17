---
name: search-documents
description: Search and read passages from the user's locally indexed Mac documents (PDFs, Word, Excel, images, Markdown, and text files) using FetchHero's read-only local MCP tools. Use when the user asks to find, quote, summarize, or verify information inside their local files.
---

# Search Local Documents with FetchHero

Use FetchHero's read-only local MCP tools to retrieve grounded passages from the user's authorized macOS folders.

## Step-by-step workflow

1. **Discover relevant passages:** Call `search` with a focused `query` and a sensible `count` (1–25, typically 5–10 for initial lookup).
2. **Narrow to one document:** Once you identify the right file from its opaque `document_id`, use:
   - `search_document` (`document_id`, `query`, `count`) to look up specific clauses, dates, or figures within that document.
   - `first` (`document_id`, `n`) to inspect the opening sections or headers in document order.
3. **Read surrounding context:** Call `get_context` (`chunk_id`, `before`, `after`, each 0–10) whenever a passage cuts off mid-section or spans a page boundary. Note that chunk indexes are zero-based and `get_context` replaces any legacy `fetch` tool.
4. **Handle size limits cleanly:** Each response is capped at 64 KiB and returns only whole chunks. If `truncated` is `true` or `next_chunk_index` is present, continue with `get_context` from the last returned `chunk_id` instead of inferring missing text.
5. **Handle missing results:** If `search` returns no relevant passages, call `get_index_status` to check whether indexing is still running, paused, or incomplete before concluding a file does not exist.

## Grounding and citation rules

- Cite the document's filename and page number (when provided) for every factual claim.
- Never fabricate paths, numbers, or clauses not present in the returned chunks.
- Remember that `document_id` and `chunk_id` are opaque identifiers tied to the current local index and may change after a file rename or re-index.
