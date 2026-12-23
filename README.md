# MojLauncher

A custom launcher for CraftMine67 Legacy Console Edition.

A revival of [LegacyLauncher](https://github.com/gradenGnostic/LegacyLauncher)
![MojLauncher](docs/screenshots/launcher-2.png)

![MojLauncher](docs/screenshots/launcher-1.png)

## Features

- **Minecraft-inspired GUI**: Pixelated interface with standard and classic themes.
- **Game Setup**: Download the latest supported Portable LCE client for Windows or Linux x64, select a local game folder, and check for required resource files.
- **Instances**: Manage multiple game installation directories and their launch options independently.
- **Profile Settings**: Configure one launcher-wide player name and track total game process runtime.
- **Custom Launch Options**: Pass the configured player name, IP, port, and server-mode arguments to compatible game builds.
- **Controller Support**: Navigate the launcher using a gamepad.
- **Skin Manager**: Import and preview 64×32 or 64×64 PNG skins, and save a legacy 64×32 skin to a compatible installation. Modern skins are cropped to their upper 32 rows; full modern skin conversion is not supported.
- **Server List**: Add and remove saved server addresses for each installation.
- **Screenshots**: Capture the launcher or an identifiable Minecraft window with F2 where supported, and browse saved screenshots.
- **Snapshots**: Create manual backups of installation directories and restore them as separate instances.
- **Launcher Music**: Play's music from the game lol.

## Installation

### Windows and Linux

1. Download and install the Windows x64 setup file, or download the experimental Linux x64 AppImage, from [MojLauncher Releases](https://github.com/Yomorei/MojLauncher/releases)
2. Open MojLauncher. If no game installation is configured, select **Install** to open Game Setup.
3. Select **Install Portable LCE** to download the platform-specific client executable, or **Choose Game Folder** to use an existing installation or folder containing compatible resources.
4. Select **Check Again**, then **Play**. Install any runtime dependencies required by your game build.

The automatic download uses my fork of the [Portable LCE releases](https://github.com/Yomorei/portable-lce/releases).

Windows uses the system `tar.exe` for archive extraction. Linux requires `unzip` for ZIP downloads or `tar` for tar.gz downloads. A native Linux x64 beta client is available in Portable LCE v0.1.1.

### From Source

1. Install Node.js and npm.
2. Clone or download this repository.
3. Install dependencies and start the launcher:

   ```bash
   npm ci
   npm start
   ```

4. Follow the same Game Setup steps above, or configure an existing installation in Options.

### Linux

Use a native x86-64 game build where possible. Download it through Game Setup or follow the [Portable LCE Linux build instructions](https://github.com/Yomorei/portable-lce#building-linux).

For an existing native build, in Options:

1. Select the directory containing the built game (normally `build/targets/app` for a source build).
2. Set Client Executable to `Minecraft.Client`.
3. Set Compatibility Layer to Default (Direct).
4. Press DONE, then PLAY.

If the game executable is missing execute permission, run `chmod +x Minecraft.Client` from the game directory. Linux support remains experimental.

## Building

### UI Assets

```bash
npm run build:ui
```

UI assets are built automatically when starting the launcher or packaging it.

### Windows Installer

On Windows x64 with Node.js and npm:

```powershell
npm ci
npm run dist:win
```

The installer is written to `dist/` as `MojLauncher-Setup-<version>.exe`.

### Linux AppImage

On an x86-64 Linux system with Node.js and npm:

```bash
npm ci
npm run dist:linux
version=$(node -p "require('./package.json').version")
chmod +x "dist/MojLauncher-${version}-x64.AppImage"
"./dist/MojLauncher-${version}-x64.AppImage"
```

If AppImage mounting fails, check your distribution's FUSE setup. Do not run the launcher as root.

The Launcher builds GitHub Actions workflow can be run manually to test and package the Windows and Linux builds. It uploads build artifacts and does not automatically publish a release.

## Configuration

### Launch Options

- **Installation Directory**: Directory containing the game installation.
- **Client Executable**: Executable path relative to the installation directory (Windows: `Minecraft.Client.exe`, Linux: `Minecraft.Client`).
- **Compatibility Layer**: Direct execution, Wine, or detected Proton runtimes on Linux.
- **Connect/Bind IP**: Optional address passed to the game using `-ip`.
- **Port**: Optional port number passed using `-port`.
- **Server Mode**: Passes `-server` to the executable; actual server behavior depends on the game build.

### Profile Settings

- **Username**: Launcher-wide player name passed using `-name`.
- **Playtime Tracking**: Records the elapsed runtime of launched game processes when they exit.

Available game features depend on the installed game build. MojLauncher is not an official Minecraft launcher and does not provide Microsoft account authentication, original game assets, or a game-version manager.

## System Requirements

- **Windows**: Windows 11 x64 development and playtesting platform.
- **Linux**: x86-64 native build and AppImage packaging supported by the source; full desktop and Steam Deck runtime testing is pending.
- **macOS**: Not supported as a release platform.
- **Node.js and npm**: Required when running or building from source; not required separately for packaged launcher installations.
- **Game Installation**: A compatible Portable LCE executable, its required resources, and any native runtime dependencies.

## Compatibility Layers (Linux)

- **Direct**: Native Linux executables (recommended).
- **Wine / Wine64**: Select a Windows game executable and install the corresponding Wine runtime using your distribution's package manager.
- **Proton**: Detected Steam compatibility runtimes can be selected. Compatibility is experimental; a native build is recommended instead.

## Dependencies

- **Electron**: Desktop application framework.
- **electron-store**: Persistent launcher configuration.
- **Three.js**: Skin visualization.
- **Tailwind CSS**: Locally compiled UI styling.
- **esbuild**: JavaScript bundling.
- **electron-builder**: Windows and Linux application packaging.

## Assets

- Controller button sprites: [greatdocbrown](https://greatdocbrown.itch.io/gamepad-ui)
- UI Sounds: Using the free version of [JDSherbert's Ultimate UI SFX Pack on itch.io](https://jdsherbert.itch.io/ultimate-ui-sfx-pack)

## Development

- **Frontend**: HTML, CSS, JavaScript.
- **Backend**: Electron with Node.js.
- **Styling**: Custom CSS and locally compiled Tailwind CSS.
- **Rendering**: Three.js.

Run the automated tests:

```bash
npm test
```

Automated tests cover installation validation, release asset selection, verified archive extraction, music mute handling, and process lifecycle on supported test platforms. They do not replace a real game playtest or verify every UI feature.

## Troubleshooting

1. **Invalid installation directory**: Select an existing game directory in Game Setup or Options.
2. **Executable not found**: Install the client or verify that the configured executable exists within the selected installation directory.
3. **Missing game resources**: Provide the required compatible local resources and select Check Again.
4. **Download or extraction failures**: Confirm that the platform-specific release is available and that the required archive utility is installed.
5. **Launch failures**: Verify that the executable runs independently of the launcher, with its required resources and runtime dependencies. Check that Server Mode is disabled if you intend to play the graphical client.
6. **Linux compatibility issues**: Linux support remains experimental. Prefer the native executable with the Direct compatibility layer.

## Contributing

Feel free to submit issues and pull requests for improvements.

## Star History

<a href="https://www.star-history.com/?repos=Yomorei%2FMojLauncher&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/image?repos=Yomorei/MojLauncher&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/image?repos=Yomorei/MojLauncher&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/image?repos=Yomorei/MojLauncher&type=date&legend=top-left" />
 </picture>
</a>
