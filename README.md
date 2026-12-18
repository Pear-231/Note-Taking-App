# Notes

## Windows x64 local release

Double-click `Notes.exe`. The browser opens [Notes](http://127.0.0.1:5202/).
Choose **File → Open Folder** to work with a folder of Markdown and plain text files.
Use **File → Add** to copy files into it. Keep the originals until you have checked the copies.
Press Ctrl+S to save. Closing the browser does not stop the server.

The tray icon may be under the taskbar overflow arrow. Double-click it or choose **Open Notes** to reopen
the app. Launching the executable again also opens the running app. Use **File → Save All**, close the
browser tabs and choose **Exit Notes** from the tray before upgrading or making a backup.

The executable includes React and the .NET runtime. No IDE, internet connection or installer is needed
to run it. Keep the executable outside the notes folder. Notes uses port 5202 on IPv4 loopback only.
Stop the development backend before launching the release. Other software on the computer can reach the
local server. Use it on a trusted personal computer.

The notes folder contains the actual files, including sibling `.assets` folders. Keep them together.
Recent folders are in `%LOCALAPPDATA%\Note-Taking-App\folders.json`. The browser remembers open tabs.
Save As copies outside the folder must be backed up separately. To upgrade, exit Notes, back up the
folder, replace the executable and launch it again. Keep the previous executable until verified.

### Backup and restore

With Notes stopped and no other program writing to the collection, open PowerShell beside the executable.
Substitute your own paths. Each destination must be a new folder under an existing parent.

```powershell
.\Notes.exe --backup "C:\Writing\Notes" "D:\Backups\Notes-2026-12-18"
.\Notes.exe --restore "D:\Backups\Notes-2026-12-18" "C:\Writing\Restored"
```

Wait for the verification message after each command. Store the backup on another drive.
Keep its `Files` folder and `Manifest.json` together. Restore checks paths, last-write times and SHA-256
hashes before copying. Linked files and folders are unsupported. Use a destination that preserves file
times, such as NTFS. If copying fails, leave the original intact and retry with a new destination.
Open the restored folder in Notes and check the contents before retiring the original.

### Building the release

On Windows x64, install the .NET 10 SDK and Node.js with npm. From the repository root run

```powershell
npm ci --prefix Frontend
npm run release
```

The output is `dist\win-x64\Notes.exe`. Build dependencies may require internet access.

## Development Setup and Running
#### Visual Studio (Backend)
- Open the solution file and press F5.

#### Visual Studio Code (Frontend)
- Open the workspace file.
- In the terminal run `cd frontend`.
- If running for the first time, run `npm install`.
- Press F5 or run `npm run dev`.

### Demo

After installing the frontend dependencies and the .NET 10 SDK, run `npm run demo` from the repository root.
The command starts both servers and opens the app in your browser, normally at http://localhost:5174.
Open Travel → Rome → Weekend.md for PNG, JPEG and GIF examples. Journal → Weekend.md has a link to repair.
Press Ctrl+C to stop it.

Each run copies `Demo Notes` into a fresh temporary directory and uses a separate recent folder list.
The terminal prints the location. The copies are disposable and may remain until you clear temporary files.
Opening another folder through the File menu still gives the app access to the real files in that folder.
