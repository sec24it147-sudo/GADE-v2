import os
import sys
import subprocess
import threading
import time

def run_command(cmd, cwd=None):
    print(f"\n[RUNNING] {cmd} (in {cwd or './'})\n")
    try:
        # On Windows, shell=True is needed to run command line tools correctly
        result = subprocess.run(cmd, shell=True, cwd=cwd, check=True)
        return result.returncode == 0
    except subprocess.CalledProcessError as e:
        print(f"\n[ERROR] Command failed with code {e.returncode}: {e.cmd}\n")
        return False

def install_deps():
    print("=== Installing Frontend Dependencies ===")
    frontend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend")
    if run_command("npm install", cwd=frontend_dir):
        print("\n[SUCCESS] Frontend dependencies installed.\n")
    else:
        print("\n[FAIL] Failed to install frontend dependencies.\n")

def build_frontend():
    print("=== Building Frontend (React Production Assets) ===")
    frontend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend")
    if run_command("npm run build", cwd=frontend_dir):
        print("\n[SUCCESS] Production build complete. Assets output to frontend/dist.\n")
    else:
        print("\n[FAIL] Production build failed.\n")

def run_production_server():
    print("=== Starting Production Server (FastAPI + Built Frontend SPA) ===")
    # Run uvicorn on port 8050
    cmd = "python -m uvicorn backend.main:app --port 8050 --host 127.0.0.1"
    try:
        print("Server starting at http://127.0.0.1:8050")
        subprocess.run(cmd, shell=True)
    except KeyboardInterrupt:
        print("\nServer stopped.")

def run_dev_servers():
    print("=== Starting Development Servers (FastAPI API + Vite Dev Server) ===")
    
    backend_cmd = "python -m uvicorn backend.main:app --reload --port 8050 --host 127.0.0.1"
    frontend_cmd = "npm run dev"
    frontend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend")
    
    processes = []
    
    def run_proc(cmd, cwd=None):
        try:
            p = subprocess.Popen(cmd, shell=True, cwd=cwd)
            processes.append(p)
            p.wait()
        except Exception as e:
            print(f"Process failed: {e}")

    # Start backend
    backend_thread = threading.Thread(target=run_proc, args=(backend_cmd,))
    backend_thread.daemon = True
    backend_thread.start()
    
    # Wait a bit for backend to initialize ports
    time.sleep(1.5)
    
    # Start frontend
    frontend_thread = threading.Thread(target=run_proc, args=(frontend_cmd, frontend_dir))
    frontend_thread.daemon = True
    frontend_thread.start()
    
    print("\n---------------------------------------------------------")
    print("🚀 Dev environment is running!")
    print(" - Backend API is live at:  http://127.0.0.1:8050")
    print(" - Frontend is live at:     http://localhost:5173")
    print("Press Ctrl+C to terminate both servers concurrently.")
    print("---------------------------------------------------------\n")
    
    try:
        while True:
            time.sleep(1)
            # Check if any subprocess has closed
            for p in processes:
                if p.poll() is not None:
                    print(f"One of the servers exited with code {p.returncode}. Shutting down...")
                    return
    except KeyboardInterrupt:
        print("\n[TERMINATING] Terminating dev servers...")
        for p in processes:
            try:
                p.terminate()
            except Exception:
                pass
        print("Dev servers shut down successfully.")

def print_help():
    print("""
Sigma Adversarial Sandbox - Run Orchestrator

Usage:
  python run.py <command>

Commands:
  install   - Run npm install inside frontend directory to fetch UI libraries.
  build     - Compile React app into production static assets.
  start     - Run FastAPI production server (serves build folder on http://127.0.0.1:8050).
  dev       - Run backend (port 8050) and frontend Vite server (port 5173) concurrently with live-reloads.
""")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print_help()
        sys.exit(1)
        
    cmd = sys.argv[1].lower()
    
    if cmd == "install":
        install_deps()
    elif cmd == "build":
        build_frontend()
    elif cmd == "start":
        # Make sure frontend is built first, otherwise warn
        dist_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend", "dist")
        if not os.path.exists(dist_path):
            print("\n[WARNING] 'frontend/dist' folder not found. We will build the frontend first to ensure static asset serving works.")
            build_frontend()
        run_production_server()
    elif cmd == "dev":
        run_dev_servers()
    else:
        print(f"Unknown command: {cmd}")
        print_help()
        sys.exit(1)
