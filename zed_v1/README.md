# Zed v1 MVP

A privacy-conscious, offline-first AI chat interface for professionals who already pay for AI APIs.

## Tech Stack

- **Frontend**: React + TypeScript + Vite
- **Desktop Framework**: Tauri
- **Styling**: TailwindCSS
- **Local Storage**: SQLite (chat history) + Encrypted localStorage (API keys)
- **Model Support**: OpenAI, Anthropic, Google

## Development Setup

### Prerequisites

1. **Node.js** (v18+)
2. **Rust** (latest stable) - Required for Tauri desktop app
3. **System dependencies**:
   - Linux: `webkit2gtk` and `rsvg2`
   - macOS: Xcode Command Line Tools
   - Windows: Microsoft Visual Studio C++ Build Tools

### Install Rust

```bash
# Install Rust (required for Tauri)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source ~/.cargo/env

# Verify installation
rustc --version
cargo --version
```

### Install System Dependencies

**Linux (Ubuntu/Debian):**
```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev pkg-config build-essential
```

**macOS:**
```bash
xcode-select --install
```

**Windows:**
```bash
# Install Visual Studio Build Tools 2019 or later
# https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio
```

### Installation

```bash
# Clone and navigate to project
cd zed_v1

# Install dependencies
npm install

# Start development server (web preview)
npm run dev

# Or start Tauri desktop app (requires Rust)
npm run tauri dev
```

### Running the App

**Web Preview (for testing UI):**
```bash
npm run dev
```
Opens at http://localhost:1420 - perfect for UI development and testing.

**Desktop App (full Tauri experience):**
```bash
npm run tauri dev
```
Creates native desktop window with full Tauri capabilities.

### Project Structure

```
src/
├── components/          # React UI components
├── services/           # Model clients and business logic
│   ├── model-clients/  # Individual AI provider clients
│   ├── model-factory.ts # Client factory
│   └── privacy-stub.ts # Privacy processing (v1 stub)
├── storage/            # Local data persistence
│   ├── database.ts     # SQLite chat history
│   └── secure-storage.ts # Encrypted API keys
├── types/              # TypeScript type definitions
├── hooks/              # React hooks
└── lib/                # Utility functions
```

### Architecture

The app follows a clean separation of concerns:

- **UI Layer**: React components with Tailwind styling
- **Service Layer**: Model clients with consistent interfaces
- **Storage Layer**: SQLite for chats, encrypted storage for API keys
- **Privacy Layer**: Stub interface ready for future implementation

### Development Commands

```bash
# Development
npm run tauri dev          # Start Tauri desktop app with hot reload
npm run dev               # Web preview only (localhost:1420)

# Building for Production
npm run tauri build        # Build for all platforms
npm run tauri build --debug # Debug build

# Platform-specific builds
npm run tauri build --target x86_64-pc-windows-msi    # Windows MSI
npm run tauri build --target x86_64-apple-darwin      # macOS DMG
npm run tauri build --target x86_64-unknown-linux-gnu  # Linux AppImage

# Testing
npm test                   # Run tests (when implemented)
```

### Build Artifacts

After running `npm run tauri build`, installable artifacts will be created in `src-tauri/target/release/bundle/`:

**Windows:**
- `.msi` installer (recommended)
- `.exe` standalone executable
- `.nsis` installer (alternative)

**macOS:**
- `.dmg` disk image (recommended)
- `.app` bundle
- `.tar.gz` archive

**Linux:**
- `.AppImage` portable app (recommended)
- `.deb` Debian package
- `.rpm` Red Hat package

### API Configuration

API keys are stored locally using encrypted localStorage. For MVP, keys are encrypted with bcrypt. Future versions should migrate to OS keychain storage.

### Privacy Features (V1 Stub)

- Privacy toggle in UI (non-functional)
- All prompts/responses pass through privacy interface
- Architecture ready for future privacy scrubbing implementation

## Model Support

### Supported Providers (V1)

- **OpenAI**: GPT-3.5-turbo, GPT-4
- **Anthropic**: Claude-3 family
- **Google**: Gemini Pro

### Adding New Providers

1. Create client in `src/services/model-clients/`
2. Implement `ModelClient` interface
3. Update `ModelFactory` to include new provider
4. Add provider to TypeScript types

## Security Notes

- API keys are stored locally only
- Keys are sent directly to model providers
- No telemetry or analytics in V1
- Offline-first architecture

## Future Extension Points

- **Privacy Scrubber**: Replace `privacy-stub.ts` with implementation
- **Keychain Storage**: Replace encrypted localStorage with OS keychain
- **Mobile Support**: Architecture ready for React Native adaptation
- **Subscription System**: hooks and interfaces ready for billing integration

## License

Private project - All rights reserved.
