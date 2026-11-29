<div align="center">
  <img src="public/icons/mark.svg" width="72" alt="TabFlow" />
  <h1>TabFlow</h1>
  <p>Projects, saved sessions and suspension for your browser tabs.</p>
</div>

<p align="center">
  <a href="#install">Install</a> |
  <a href="#features">Features</a> |
  <a href="#guides">Guides</a> |
  <a href="#development">Development</a>
</p>

TabFlow is a Manifest V3 extension for Chromium-based browsers. Manage large tab collections across windows from a side panel: organize projects, keep related pages together, and save a session to return to later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview.png">
  <img alt="TabFlow sidebar with projects, categories and nested references" src="docs/images/overview-light.png">
</picture>

Overview background: [Vue documentation](https://vuejs.org/guide/introduction.html) by Vue contributors, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Third-party images and promotional content are hidden.

## Features

- **Project workspaces.** Organize tabs into projects and categories independently of browser windows and native groups.
- **Connected research.** Keep related pages in named, collapsible branches with up to five levels. Reorder tabs, categories and projects with drag-and-drop.
- **Search and tags.** Find tabs across windows by title, address, notes, tags and cached page-text previews.
- **Saved sessions.** Save snapshots, resume missing tabs, review changes and export portable backups.
- **Tab suspension.** Reduce memory use by keeping inactive tabs in lightweight placeholders with their original addresses preserved. Configure automatic suspension and site exceptions.
- **Optional AI assistance.** Ask about selected tabs, generate organization drafts, suggest tags and edit the workspace through an OpenAI-compatible endpoint.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/projects.png">
  <img alt="Project tabs in the full workspace" src="docs/images/projects-light.png">
</picture>

## Install

TabFlow currently loads as an unpacked extension. It requires a Chromium-based browser with side-panel support, version 121 or newer.

1. Download the extension ZIP from [Releases](https://github.com/b1ink0/tabflow/releases/latest) and extract it to a permanent folder.
2. Open the browser's extension-management page (`chrome://extensions`) and enable **Developer mode**.
3. Select **Load unpacked** and choose the extracted folder containing `manifest.json`.
4. Pin TabFlow and select its toolbar icon to open the side panel. **Ctrl+Shift+Y** opens the full workspace when available.

## Guides

- [Tab management, sessions and suspension](docs/workflows.md)
- [AI assistance and organization drafts](docs/assistant.md)
- [Settings and troubleshooting](docs/configuration.md)
- [Data storage and sharing](docs/privacy.md)

Workspace data is stored in the extension. AI features send selected context to the configured model endpoint. Attached images require an image-capable model.

## Development

Requires Node.js 22 or newer and Bun 1.4.2 or newer.

```sh
bun install --frozen-lockfile
bun run build
bun run install:extension
```

Load `.output/chrome-mv3` as an unpacked extension. Builds go to `.output/build/chrome-mv3`. The install command copies the build to the loaded folder. After an update, use TabFlow's **Save & reload**. `bun run dev` starts the WXT development build.

See [contributing](docs/contributing.md) for checks and screenshot generation, [architecture](docs/architecture.md) for the system overview, and [design system](docs/design-system.md) for interface principles.

## License

[MIT](LICENSE)
