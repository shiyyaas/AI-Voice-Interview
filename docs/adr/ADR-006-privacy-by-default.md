# ADR-006: Privacy by default

Status: Accepted (Phase 1)

Vapi recording URLs are never persisted. Transcripts are stored; raw audio is not. The
product-alignment migration scrubs `recordingUrl` from existing session metadata. Session
deletion is available through the interviews API. A consent screen and a scheduled
retention job are staged for Phase 6.
