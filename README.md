# AgriPulse AP - Agro Advisory & Management Platform

A modern, responsive agriculture advisory and farmer services dashboard built with **React 19**, **Vite 8**, **Tailwind CSS v4**, and **Lucide Icons**, featuring live multilingual Google Translate dynamic switching for 100+ global and Indian regional languages.

---

## 🚀 How to Run Locally

### 1. Prerequisites
Make sure you have installed on your computer:
- **Node.js** (**v22.12.0+ LTS** — required by Vite 8 & `@rolldown/plugin-babel`; Node 18 is **not** supported)  
  Download: [https://nodejs.org](https://nodejs.org)
- **npm** (comes bundled with Node.js) or **pnpm** / **yarn** / **bun**

Check your installed versions in terminal/command prompt:
```bash
node -v
npm -v
```

---

### 2. Download / Extract the Project
- If you downloaded a **ZIP** from AI Studio:
  1. Extract the ZIP file to a folder on your computer (e.g., `~/projects/agripulse` or `C:\projects\agripulse`).
  2. Open your Terminal (macOS/Linux) or Command Prompt / PowerShell (Windows).
  3. Navigate into the extracted project folder:
     ```bash
     cd path/to/extracted-folder
     ```

---

### 3. Install Dependencies
Run the following command to download and install all required packages:

```bash
npm install
```
*(If using `bun`, run `bun install`; if using `pnpm`, run `pnpm install`)*

---

### 4. (Optional) Configure Environment Variables
If you use features requiring an API key:
1. Duplicate `.env.example` to create a `.env` file:
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```
   - **Windows (PowerShell):**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **Windows (CMD):**
     ```cmd
     copy .env.example .env
     ```
2. Open `.env` and add your keys if needed (e.g. `GEMINI_API_KEY`).

---

### 5. Start the Development Server
Run:

```bash
npm run dev
```

You will see output similar to:
```
  VITE v8.x.x  ready in 250 ms

  ➜  Local:   http://localhost:3000/
  ➜  Network: http://<your-ip>:3000/
  ➜  press h + enter to show help
```

---

### 6. View in Your Browser
Open your browser and navigate to:
**[http://localhost:3000](http://localhost:3000)**

---

## 🛠️ Other Available Scripts

- **`npm run build`**: Compiles and bundles TypeScript and React assets into an optimized production-ready `dist/` folder.
- **`npm run preview`**: Starts a local web server to preview the production build from `dist/`.
- **`npm run lint`**: Checks for TypeScript type errors (`tsc --noEmit`).

---

## 💡 Troubleshooting

- **Port 3000 already in use?**
  Run Vite on another port:
  ```bash
  npx vite --port 3001
  ```
- **Node version error (`SyntaxError: ... does not provide an export named 'styleText'` on Node 18)?**
  Vite 8 uses Rolldown, which requires `node:util`'s `styleText` API (unavailable in Node 18). Upgrade to **Node v22.12+ LTS**:
  ```bash
  # Using nvm / nvm-windows
  nvm install 22
  nvm use 22
  ```
- **LocatorJS browser extension (`No source info found for this element`)?**
  **React 19** removed `_debugSource` from Fiber nodes, so the LocatorJS extension requires the Babel JSX plugin (`@locator/babel-jsx`). This project is pre-configured in `vite.config.ts` (`@rolldown/plugin-babel` + `@babel/core@^7.29.0` + `@locator/babel-jsx/dist`) for `npm run dev` — simply run `npm install` and restart `npm run dev` (hard-refresh the browser tab with `Ctrl+Shift+R`). Note that `@locator/babel-jsx` requires `@babel/core` v7 (`^7.29.0`), not Babel 8.
- **Clean reinstall if dependencies get corrupted:**
  ```bash
  rm -rf node_modules package-lock.json
  npm install
  ```
