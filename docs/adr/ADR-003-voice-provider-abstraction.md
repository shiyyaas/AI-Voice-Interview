# ADR-003: Voice provider abstraction

Status: Accepted (Phase 5 boundary, Vapi interim)

The UI depends on the voice engine context, not on Vapi types. `VapiVoiceService` is the
interim provider. A `VoiceProvider` interface and a Gemini Live adapter are staged for
Phase 5. Missing provider credentials surface as an explicit `503`/text-mode hint instead
of simulated call ids.
