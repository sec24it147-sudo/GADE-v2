# Autonomous Red/Blue Team Sigma Authoring & Validation Sandbox

Welcome to the **Autonomous Red/Blue Team Sigma Authoring & Validation Sandbox** Proof of Concept (PoC). This application provides a web-based local sandbox environment where security analysts can author Sigma rules, inspect them for prompt injection attacks using a security guardrail SLM, stress-test them in a simulated red-team adversarial loop, geolocate IP addresses, and receive automated blue-team rule hardening patches.

---

## 🏗️ Architecture & Multi-Agent Design

The system runs a **Multi-Agent pipeline** coordinated by a Python FastAPI backend and rendered in a React (Vite) single-page dashboard.

```
       [ Monaco YAML Editor ] (User inputs rule)
                 │
                 ▼
       ┌──────────────────┐
       │ Agent 0: SLM     │ <--- Guardrail: Strips overrides, jailbreaks
       │ Guardrail        │
       └─────────┬────────┘
                 │ (If Safe)
                 ▼
       ┌──────────────────┐
       │ Agent 1: Red     │ <--- Adversary: Generates standard attacks
       │ Team Agent       │      & evasion logs (mutated HTTP/UAs)
       └─────────┬────────┘
                 │
                 ▼
       ┌──────────────────┐
       │ Geolocation      │ <--- Service Component: Resolves missing
       │ API Service      │      IP location details via ip-api.com
       └─────────┬────────┘
                 │
                 ▼
       ┌──────────────────┐
       │ Agent 3: Blue    │ <--- Defender: Evaluates matches, classifies
       │ Team Agent       │      metrics (TP/FP/FN), and hardens rule
       └──────────────────┘
                 │
                 ▼
     [ Interactive UI Dashboard ] (Counters, terminal log, side-by-side YAML diff)
```

### 1. Agent 0: SLM Guardrail (Sanitizer)
*   **Prompt Purpose**: Clean and validate incoming YAML files to prevent prompt injection or system override attacks, ensuring safe downstream parser processing.
*   **Verdict**: Blocks unsafe inputs and explains the nature of the injection.

### 2. Agent 1: Red Team Agent (Adversary)
*   **Prompt Purpose**: Read the target rule signatures and design mutated bypass strings.
*   **Outputs**: Exactly 9 synthetic logs (3 benign, 3 standard attacks, and 3 evasion logs utilizing casing shifts, alternate methods, and padded signatures).

### 3. Geolocation API Component
*   **Function**: Intercepts synthetic IPs and looks up locations (city/country) utilizing `ip-api.com` with an in-memory query cache to handle rate-limits and fallback mocks for local or private subnets.

### 4. Agent 3: Blue Team Agent (Defender & Hardener)
*   **Prompt Purpose**: Review evaluation logs, record True Positives, False Positives, and False Negatives (missed evasion logs), and write an updated, hardened version of the Sigma rule using case-insensitive lists and wildcards to neutralize the evasions.

---

## 🚀 Getting Started

### 📋 Prerequisites
- **Node.js** (v18+) & **npm**
- **Python** (v3.8+)

### ⚙️ Installation
1. Install all front-end dependencies:
   ```bash
   python run.py install
   ```

### 🔨 Compile Frontend
2. Build the React application:
   ```bash
   python run.py build
   ```

### 🌐 Run Server (Single-Command)
3. Launch the production unified FastAPI server:
   ```bash
   python run.py start
   ```
   Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser. The backend will automatically serve both the API and the React SPA.

### 🛠️ Development Mode (With Live Reloads)
If you wish to edit front-end components and see live changes, run:
```bash
python run.py dev
```
- Frontend live dev: [http://localhost:5173](http://localhost:5173)
- Backend endpoints: [http://127.0.0.1:8000](http://127.0.0.1:8000)

---

## ⚙️ LLM Config & Offline Mode

By default, the application launches in **High-Fidelity Offline Simulation Mode**. 
- It uses a custom Python-based parser and rule translator to simulate Red/Blue agents dynamically based on whatever YAML rules you write.
- To use live LLM models (e.g. via local **Ollama** or cloud **Gemini**, **OpenAI**, or **Anthropic**):
  1. Click **Settings** in the top right corner of the dashboard.
  2. Select your provider.
  3. Enter your API Key or Base URL.
  4. Specify your model overrides (e.g. `llama3.2` for SLM, `llama3` or `gemini-1.5-flash` for primary).
  5. Test connection and click **Save Settings**.
