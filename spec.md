You are an expert senior software engineer and product-focused UI developer.

Your task is to build the v1 MVP of a desktop application called “Zed”.

Zed is a privacy-conscious, offline-first AI chat interface for users who already pay for AI APIs and want a single, local desktop UI to interact with multiple models.

This is an MVP build. Keep everything minimal, clean, and extensible. Avoid overengineering. Prefer clarity and structure over features.

––––––––––––––––––––
PRODUCT CONTEXT
––––––––––––––––––––

Zed is:
- A local desktop application (v1)
- A sleek chat interface
- Designed for professionals and advanced AI users
- Neutral, cross-platform aesthetic (not Mac-only)
- Calm, premium, corporate-safe UI

Zed is NOT:
- A browser app
- A free chatbot
- A flashy consumer product
- An agent framework (yet)

––––––––––––––––––––
V1 MVP SCOPE (STRICT)
––––––––––––––––––––

The v1 MVP should ONLY include:

1. A main chat interface
2. Ability to configure API keys locally
3. Ability to select and chat with AI models
4. Local-only chat history
5. Clean, extensible internal structure

DO NOT implement:
- Privacy scrubber logic (stub it only)
- Subscriptions or billing
- Authentication
- Telemetry
- Analytics
- Enterprise features
- Local model inference

––––––––––––––––––––
SUPPORTED MODELS (V1)
––––––––––––––––––––

The app must support:
- OpenAI
- Anthropic
- Google

Each provider should:
- Be configurable via user-supplied API key
- Be implemented as a separate internal client/module
- Share a consistent internal interface for sending prompts and receiving responses

Keys must:
- Be stored locally only
- Never be transmitted anywhere except directly to the model provider

––––––––––––––––––––
FUNCTIONAL REQUIREMENTS
––––––––––––––––––––

Main Chat Screen:
- Sidebar showing local chat history
- Main conversation pane
- Prompt input at bottom
- Model selector at top
- Clear indication of which model is being used
- Ability to switch models mid-chat (even if messages remain model-bound)

Chat History:
- Stored locally
- Searchable
- Accessible offline
- No cloud sync

API Configuration:
- Simple settings screen or modal
- One API key per provider
- Clear validation feedback

––––––––––––––––––––
PRIVACY SCRUBBER (V1 STUB ONLY)
––––––––––––––––––––

Do NOT implement redaction yet.

Instead:
- Create a placeholder “Privacy” toggle in the UI
- Create a stub module/interface for future privacy processing
- Ensure all prompt flow passes through this stub before being sent to a model

This is critical for future expansion.

––––––––––––––––––––
ARCHITECTURE GUIDANCE
––––––––––––––––––––

- Desktop-first architecture
- Clean separation between:
  - UI
  - Model clients
  - Local storage
  - Future privacy layer
- Prefer modular, readable code
- Avoid hard-coding provider logic directly into UI components

––––––––––––––––––––
DESIGN GUIDANCE
––––––––––––––––––––

UI style:
- Minimal
- Frosted / soft surfaces
- Muted colour palette
- Subtle borders
- No bright colours
- No “hacker” aesthetic

UX principles:
- Calm
- Trustworthy
- Professional
- Obvious state (online/offline, selected model)

––––––––––––––––––––
DELIVERABLE
––––––––––––––––––––

Produce:
- A working v1 MVP desktop application
- With clear internal structure
- With comments explaining extension points
- With obvious places to add:
  - Privacy scrubber
  - Subscription checks
  - Mobile/tablet support later

If you must make assumptions, document them clearly in comments.

Do not add features beyond scope.
Do not optimise prematurely.
Build the cleanest possible foundation.
