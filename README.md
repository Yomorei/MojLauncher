# MojLauncher

A custom launcher for CraftMine67 Legacy Console Edition.

A revival of [LegacyLauncher](https://github.com/gradenGnostic/LegacyLauncher), focused on local game installations, usability, and maintainability.
<img width="1277" height="717" alt="image" src="https://github.com/user-attachments/assets/eaa9bae6-3b3b-4e39-a3c1-156e34abf3cc" />


## Features

- **Minecraft-inspired GUI**: Pixelated interface with standard and classic themes
- **Install-Script**: So you can just get straight to playing CraftMine67 built on the Unity Engine ;P
- **Local Game Installations**: Launch compatible game builds directly
- **Instances**: Manage multiple installations independently
- **Profiles**: Configure your username and track playtime
- **Custom Launch Options**: Configure IP, port, and server mode
- **Controller Support**: Navigate the launcher using a gamepad
- **Skin Editor**: Import, preview, and customize compatible player skins
- **Server List**: Manage saved server addresses
- **Screenshots**: Browse captured screenshots
- **Snapshots**: Back up installations and restore them as separate instances

## Installation

### From Source

1. Install Node.js and npm.
2. Clone or download this repository.
3. Install dependencies:

   ```bash
   npm ci
   ```

4. Run the launcher:

   ```bash
   npm start
   ```

5. Open Options and select your game installation directory.
6. Set the client executable name and press DONE.
7. Press PLAY.

A compatible local game installation is required.

## Building

### UI Assets

```bash
npm run build:ui
```

UI assets are built automatically when starting the launcher.

## Configuration

### Launch Options

- **Installation Directory**: Directory containing the game installation
- **Client Executable**: Executable filename (default: `Minecraft.Client.exe`)
- **Compatibility Layer**: Direct execution, Wine, or Proton on supported systems
- **Connect/Bind IP**: Optional IP address
- **Port**: Optional port number
- **Server Mode**: Pass the headless server argument to compatible game builds

### Profile Settings

- **Username**: Your in-game player name
- **Playtime Tracking**: Automatically tracks total playtime

Available game features depend on the installed game build.

## System Requirements

- **Windows**: Tested on Windows 11 x64
- **Linux**: Experimental; not currently verified
- **Node.js and npm**: Required when running from source
- **Game Installation**: A compatible local executable and its required resources. cough cough portable Ice

## Compatibility Layers (Linux)

The launcher includes experimental support for:

- **Direct**: Native Linux executables
- **Wine**: Windows executable compatibility
- **Proton**: Steam's compatibility layer

Linux compatibility has not yet been "tested" by me though so if there are problem, that's sorta a you problem.

## Dependencies

- **Electron**: Desktop application framework
- **electron-store**: Persistent launcher configuration
- **Three.js**: Skin visualization
- **Tailwind CSS**: Locally compiled UI styling
- **esbuild**: JavaScript bundling

## Assets

- Controller button sprites: [greatdocbrown](https://greatdocbrown.itch.io/gamepad-ui)
- UI Sounds: Using the free version of [JDSherbert's Ultimate UI SFX Pack on itch.io](https://jdsherbert.itch.io/ultimate-ui-sfx-pack)

## Development

The launcher is built with a bunch of bullllshiiit

- **Frontend**: HTML, CSS, JavaScript
- **Backend**: Electron with Node.js
- **Styling**: Custom CSS and locally compiled Tailwind CSS
- **Rendering**: Three.js

## Troubleshooting

### Common Issues

1. **Invalid installation directory**: Select an existing game installation in Options.
2. **Executable not found**: Verify that the configured executable exists within the installation directory.
3. **Missing game resources**: Verify that the complete game installation is present.
4. **Launch failures**: Verify that the executable runs independently of the launcher.
5. **Linux compatibility issues**: Linux support remains experimental.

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
