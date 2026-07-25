import os
import csv
import logging
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import List, Dict, Any, Optional

from backend.config import load_config, save_config, ProviderSettings
from backend.geo_ip import resolve_ip
from backend.evaluator import evaluate_sigma_rule
from backend.agents import run_adversarial_battle_loop, call_llm

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Autonomous Sigma Red/Blue Sandbox API")

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load dataset on startup
DATASET_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "DATASET", "advanced_cybersecurity_data.csv")
dataset_logs: List[Dict[str, Any]] = []

def load_dataset():
    global dataset_logs
    if not os.path.exists(DATASET_PATH):
        logger.error(f"Dataset CSV not found at {DATASET_PATH}")
        return
        
    try:
        with open(DATASET_PATH, mode="r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for idx, row in enumerate(reader):
                # Standardize columns to lowercase for standard JSON use
                anomaly_val = row.get("Anomaly_Flag", "0")
                dataset_logs.append({
                    "id": idx + 1,
                    "timestamp": row.get("Timestamp"),
                    "ip_address": row.get("IP_Address"),
                    "req_type": row.get("Request_Type"),
                    "status_code": int(row.get("Status_Code", 200)),
                    "anomaly_flag": anomaly_val in ("1", "True", "true"),
                    "user_agent": row.get("User_Agent"),
                    "session_id": row.get("Session_ID"),
                    "location": row.get("Location")
                })
        logger.info(f"Successfully loaded {len(dataset_logs)} logs from baseline dataset.")
    except Exception as e:
        logger.error(f"Error loading dataset: {e}")

load_dataset()

# ==========================================
# Pydantic Schemas
# ==========================================
class RuleInput(BaseModel):
    rule_yaml: str
    settings: Optional[ProviderSettings] = None

class ConnectionTestInput(BaseModel):
    settings: ProviderSettings

# ==========================================
# API Routes
# ==========================================
@app.get("/api/config", response_model=ProviderSettings)
async def get_config():
    return load_config()

@app.post("/api/config")
async def update_config(settings: ProviderSettings):
    save_config(settings)
    return {"message": "Configuration saved successfully."}

@app.post("/api/test-connection")
async def test_connection(input_data: ConnectionTestInput):
    settings = input_data.settings
    if settings.provider == "mock":
        return {"status": "success", "message": "Simulation Mode is online and operational."}
    
    try:
        # Test connection with a short query
        test_sys = "You are a test agent."
        test_user = "Respond with 'pong' if you hear this."
        res = call_llm(test_sys, test_user, settings)
        return {
            "status": "success", 
            "message": f"Successfully connected to {settings.provider.upper()}.",
            "response": res.strip()
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Connection check failed: {str(e)}"
        )

@app.get("/api/logs")
async def get_logs(
    page: int = 1,
    page_size: int = 50,
    search: str = "",
    anomaly_flag: Optional[bool] = None
):
    """Retrieves paginated and filtered logs from the baseline dataset."""
    filtered = dataset_logs
    
    if search:
        search_lower = search.lower()
        filtered = [
            l for l in filtered if
            search_lower in str(l.get("ip_address")).lower() or
            search_lower in str(l.get("user_agent")).lower() or
            search_lower in str(l.get("location")).lower()
        ]
        
    if anomaly_flag is not None:
        filtered = [l for l in filtered if l.get("anomaly_flag") == anomaly_flag]
        
    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    
    return {
        "total": len(filtered),
        "page": page,
        "page_size": page_size,
        "logs": filtered[start_idx:end_idx]
    }

@app.post("/api/evaluate-dataset")
async def evaluate_full_dataset(input_data: RuleInput):
    """
    Evaluates the rule against the entire 10,000-record dataset 
    using the high-performance local evaluator.
    """
    if not dataset_logs:
        raise HTTPException(status_code=500, detail="Base dataset is empty or not loaded.")
        
    tp = 0
    fp = 0
    fn = 0
    tn = 0
    matched_sample = []
    
    for log in dataset_logs:
        matched, reason = evaluate_sigma_rule(log, input_data.rule_yaml)
        anomaly = log["anomaly_flag"]
        
        if matched:
            if anomaly:
                tp += 1
            else:
                fp += 1
            if len(matched_sample) < 50:
                matched_sample.append({**log, "match_reason": reason, "matched": True})
        else:
            if anomaly:
                fn += 1
            else:
                tn += 1
                
    total_eval = tp + fp + fn + tn
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0
    f1 = 2 * (precision * recall) / (precision + recall) if (precision + recall) > 0 else 0
    
    return {
        "metrics": {
            "total_evaluated": total_eval,
            "tp_count": tp,
            "fp_count": fp,
            "fn_count": fn,
            "tn_count": tn,
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1_score": round(f1, 4)
        },
        "matched_sample": matched_sample
    }

@app.post("/api/battle")
async def run_battle(input_data: RuleInput):
    """Runs the Red/Blue adversarial battle sandbox loop."""
    settings = input_data.settings or load_config()
    try:
        result = run_adversarial_battle_loop(input_data.rule_yaml, settings)
        return result
    except Exception as e:
        logger.error(f"Adversarial battle error: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Adversarial battle loop failed: {str(e)}"
        )

# Serve built frontend static files if available
FRONTEND_DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "dist")
if os.path.exists(FRONTEND_DIST):
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="static")
    logger.info("Serving built React frontend from static directory.")
else:
    logger.warning("React distribution build (frontend/dist) not found. Serving API routes only. Dev server required.")
