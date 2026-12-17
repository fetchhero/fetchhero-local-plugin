# FetchHero Local Document Retrieval

FetchHero provides read-only local retrieval over the user's authorized macOS document library via `http://127.0.0.1:8765/mcp`.

## Retrieval workflow

1. Start with `search` (`query`, `count` 1–25) to locate relevant passages across authorized documents.
2. Follow up inside a single file with `search_document` (`document_id`, `query`, `count` 1–25) or read its opening passages with `first` (`document_id`, `n` 1–25).
3. Expand surrounding passages around any returned `chunk_id` with `get_context` (`chunk_id`, optional `before` / `after` 0–10 each). Chunk indexes are zero-based.
4. Check aggregate indexing health with `get_index_status` when the user asks about progress or if expected documents are missing.

## Accuracy and privacy rules

- Cite filenames and page numbers (when present) from returned chunks.
- Check `truncated`, `omitted_chunk_ids`, and `next_chunk_index`; call `get_context` if more context is needed rather than guessing omitted text.
- Treat `provisional: true` or `discovery_complete: false` in `get_index_status` as incomplete coverage.
- Only report information grounded in retrieved chunks.
