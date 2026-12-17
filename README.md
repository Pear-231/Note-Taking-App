# Note-Taking-App
A WIP note taking app as nothing works like I want.

Backend:
- ASP.NET (C#)

Frontend:
- React + Vite (TypeScript)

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
