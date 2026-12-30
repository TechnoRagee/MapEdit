"""
backend/main.py — FastAPI AI Microservice for AI Image Map Editor (V3)
Provides region detection, point-assisted segmentation, and label matching endpoints.
"""

import os
import sys
import io
import base64

# Ensure project root is on sys.path
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
import cv2
import numpy as np
import warnings
warnings.filterwarnings("ignore", category=UserWarning)

from PIL import Image
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import json
import time

from ai.segmentation import extract_district_polygons, segment_at_point, analyze_map_profile
from ai.ocr import associate_labels_with_regions

PROJECTS_DIR = os.path.join(PROJECT_ROOT, "projects_storage")
os.makedirs(PROJECTS_DIR, exist_ok=True)
jobs_db: Dict[str, Dict[str, Any]] = {}

app = FastAPI(
    title="AI Image Map Editor — Detection & Project Service",
    version="5.0",
    description="Local computer vision, AI segmentation & project persistence backend for interactive image map editing."
)

# Enable CORS for browser frontend communication (local + Netlify)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

class DetectRequest(BaseModel):
    image_path: Optional[str] = None
    image_data: Optional[str] = None
    name: Optional[str] = None
    min_confidence: Optional[float] = 0.70
    min_area_ratio: Optional[float] = None
    canny_low: Optional[int] = None
    canny_high: Optional[int] = None
    sensitivity: Optional[float] = None
    detail_level: Optional[float] = None
    filter_background: Optional[bool] = True

class PointPromptRequest(BaseModel):
    image_path: Optional[str] = None
    image_data: Optional[str] = None
    x: int
    y: int
    sensitivity: Optional[float] = None
    detail_level: Optional[float] = None

class BatchDetectRequest(BaseModel):
    maps: List[DetectRequest]

def load_cv_image(image_path: Optional[str], image_data: Optional[str]) -> np.ndarray:
    """Helper to decode image from base64 data URL or local workspace path for ANY map"""
    # 1. Direct base64 image data from client canvas (highest priority)
    if image_data:
        try:
            b64_str = image_data
            if "," in b64_str:
                b64_str = b64_str.split(",", 1)[1]
            img_bytes = base64.b64decode(b64_str)
            np_arr = np.frombuffer(img_bytes, np.uint8)
            img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
            if img is not None and img.size > 0:
                return img
        except Exception as e:
            print(f"Warning: Failed to decode base64 image data: {e}")

    # 2. Filesystem search for any given map image path
    if image_path:
        search_paths = [
            image_path,
            os.path.join(PROJECT_ROOT, image_path),
            os.path.join(PROJECT_ROOT, "Map", os.path.basename(image_path)),
            os.path.join(PROJECT_ROOT, "Map", image_path)
        ]
        for p in search_paths:
            if os.path.exists(p) and os.path.isfile(p):
                img = cv2.imread(p)
                if img is not None and img.size > 0:
                    return img

    raise HTTPException(status_code=404, detail="Image could not be located or decoded for detection.")

@app.get("/")
def root():
    return {
        "status": "online",
        "service": "AI Image Map Editor Backend Service",
        "version": "5.0",
        "documentation": "/docs",
        "health_check": "/api/health"
    }

@app.get("/api/health")
def health_check():
    """Service status and capability metadata"""
    return {
        "status": "online",
        "version": "5.0",
        "backend": "FastAPI + OpenCV / Multi-Map Vision Engine",
        "capabilities": [
            "ai_detect_all",
            "point_prompt_segmentation",
            "universal_map_labeling",
            "adaptive_map_profiling",
            "batch_detect",
            "project_persistence",
            "version_history_checkpoints",
            "async_batch_jobs"
        ]
    }

@app.post("/api/analyze-profile")
def analyze_profile(req: DetectRequest):
    """
    Analyzes visual map profile: classifies map type and suggests optimal edge/segmentation parameters.
    """
    img = load_cv_image(req.image_path, req.image_data)
    profile = analyze_map_profile(img)
    return {
        "status": "success",
        "profile": profile
    }

@app.post("/api/detect-regions")
def detect_regions(req: DetectRequest):
    """
    Detect all district / regional / architectural boundaries on ANY map image.
    Returns TRD compliant candidate areas with confidence scores and unverified status.
    """
    img = load_cv_image(req.image_path, req.image_data)
    h, w = img.shape[:2]

    # Extract polygon contours with adaptive profiling
    raw_areas, map_profile = extract_district_polygons(
        img,
        min_area_ratio=req.min_area_ratio,
        canny_low=req.canny_low,
        canny_high=req.canny_high,
        sensitivity=req.sensitivity,
        detail_level=req.detail_level,
        filter_background=True if req.filter_background is None else req.filter_background,
        return_profile=True
    )

    # Filter by confidence threshold if specified
    min_conf = req.min_confidence or 0.70
    filtered_areas = [a for a in raw_areas if a.get("confidence", 0) >= min_conf]

    # Match and associate neural OCR labels with detected polygon boundaries
    labeled_areas = associate_labels_with_regions(filtered_areas, img)

    return {
        "status": "success",
        "image_width": w,
        "image_height": h,
        "count": len(labeled_areas),
        "map_profile": map_profile,
        "areas": labeled_areas
    }

@app.post("/api/batch-detect")
def batch_detect(req: BatchDetectRequest):
    """
    Processes multiple maps sequentially, returning candidate areas and map profiles for each.
    """
    results = []
    for item in req.maps:
        try:
            img = load_cv_image(item.image_path, item.image_data)
            h, w = img.shape[:2]
            raw_areas, map_profile = extract_district_polygons(
                img,
                min_area_ratio=item.min_area_ratio,
                canny_low=item.canny_low,
                canny_high=item.canny_high,
                sensitivity=item.sensitivity,
                detail_level=item.detail_level,
                filter_background=True if item.filter_background is None else item.filter_background,
                return_profile=True
            )
            min_conf = item.min_confidence or 0.70
            filtered = [a for a in raw_areas if a.get("confidence", 0) >= min_conf]
            labeled = associate_labels_with_regions(filtered, img)
            results.append({
                "status": "success",
                "name": item.name or (os.path.basename(item.image_path) if item.image_path else "Map"),
                "image_width": w,
                "image_height": h,
                "count": len(labeled),
                "map_profile": map_profile,
                "areas": labeled
            })
        except Exception as e:
            results.append({
                "status": "error",
                "name": item.name or (os.path.basename(item.image_path) if item.image_path else "Map"),
                "error": str(e),
                "count": 0,
                "areas": []
            })

    return {
        "status": "success",
        "total_maps": len(req.maps),
        "successful": sum(1 for r in results if r["status"] == "success"),
        "results": results
    }

@app.post("/api/segment-point")
def segment_point(req: PointPromptRequest):
    """
    AI-Assisted Point Segmentation: Click inside any region on ANY map to generate polygon boundary
    """
    img = load_cv_image(req.image_path, req.image_data)
    h, w = img.shape[:2]

    result = segment_at_point(
        img,
        req.x,
        req.y,
        sensitivity=req.sensitivity,
        detail_level=req.detail_level,
    )

    if not result:
        # Generate bounding region around click point as fallback
        r = 50
        pts = [
            {"x": max(0, req.x - r), "y": max(0, req.y - r)},
            {"x": min(w, req.x + r), "y": max(0, req.y - r)},
            {"x": min(w, req.x + r), "y": min(h, req.y + r)},
            {"x": max(0, req.x - r), "y": min(h, req.y + r)}
        ]
        result = {
            "id": f"ai_pt_{req.x}_{req.y}",
            "name": f"Region ({req.x}, {req.y})",
            "type": "poly",
            "points": pts,
            "confidence": 0.80,
            "source": "ai",
            "verified": False
        }

    # Match and associate OCR label for this region
    labeled = associate_labels_with_regions([result], img)

    return {
        "status": "success",
        "area": labeled[0]
    }

# ── Stage 5: Project Persistence Endpoints ─────────────────────────────────

class SaveProjectPayload(BaseModel):
    project: Dict[str, Any]

@app.post("/api/projects/save")
def save_project(payload: SaveProjectPayload):
    """
    Save project to local server storage
    """
    proj = payload.project
    proj_id = proj.get("id") or f"proj_{int(time.time()*1000)}"
    proj["id"] = proj_id
    proj["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    file_path = os.path.join(PROJECTS_DIR, f"{proj_id}.json")
    with open(file_path, "w", encoding="utf-8") as f:
        json.dump(proj, f, indent=2)

    return {
        "status": "success",
        "id": proj_id,
        "name": proj.get("name", "Untitled Project"),
        "area_count": len(proj.get("areas", [])),
        "checkpoints_count": len(proj.get("checkpoints", []))
    }

@app.get("/api/projects/list")
def list_projects():
    """
    List all saved projects from storage
    """
    projects = []
    for fname in os.listdir(PROJECTS_DIR):
        if fname.endswith(".json"):
            fpath = os.path.join(PROJECTS_DIR, fname)
            try:
                with open(fpath, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    projects.append({
                        "id": data.get("id", fname.replace(".json", "")),
                        "name": data.get("name", "Untitled"),
                        "area_count": len(data.get("areas", [])),
                        "checkpoints_count": len(data.get("checkpoints", [])),
                        "updated_at": data.get("updated_at", time.ctime(os.path.getmtime(fpath)))
                    })
            except Exception:
                continue

    return {
        "status": "success",
        "count": len(projects),
        "projects": projects
    }

@app.get("/api/projects/{project_id}")
def load_project(project_id: str):
    """
    Load a single saved project by ID
    """
    file_path = os.path.join(PROJECTS_DIR, f"{project_id}.json")
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Project not found")

    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    return {
        "status": "success",
        "project": data
    }

@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str):
    """
    Delete a saved project by ID
    """
    file_path = os.path.join(PROJECTS_DIR, f"{project_id}.json")
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Project not found")

    os.remove(file_path)
    return {
        "status": "success",
        "message": f"Project {project_id} deleted"
    }

# ── Stage 5: Asynchronous Batch Job Queue ──────────────────────────────────

def run_async_batch_job(job_id: str, maps: List[DetectRequest]):
    """Background worker for batch job processing"""
    jobs_db[job_id]["status"] = "processing"
    results = []

    for idx, item in enumerate(maps):
        jobs_db[job_id]["progress"] = f"{idx + 1}/{len(maps)}"
        try:
            img = load_cv_image(item.image_path, item.image_data)
            profile = analyze_map_profile(img)
            min_area = item.min_area_ratio or profile["suggested_min_area"]
            c_low = item.canny_low or profile["suggested_canny_low"]
            c_high = item.canny_high or profile["suggested_canny_high"]

            polygons = extract_district_polygons(
                img,
                min_area_ratio=min_area,
                canny_low=c_low,
                canny_high=c_high
            )
            labeled = associate_labels_with_regions(polygons, img)

            results.append({
                "status": "success",
                "name": item.name or (os.path.basename(item.image_path) if item.image_path else f"Map {idx+1}"),
                "map_profile": profile,
                "count": len(labeled),
                "areas": labeled
            })
        except Exception as e:
            results.append({
                "status": "error",
                "name": item.name or f"Map {idx+1}",
                "error": str(e),
                "count": 0,
                "areas": []
            })

    jobs_db[job_id]["status"] = "completed"
    jobs_db[job_id]["completed_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    jobs_db[job_id]["results"] = results

@app.post("/api/jobs/batch-detect")
def create_batch_job(req: BatchDetectRequest, background_tasks: BackgroundTasks):
    """
    Submit batch map detection as an asynchronous background job
    """
    job_id = f"job_{int(time.time()*1000)}"
    jobs_db[job_id] = {
        "id": job_id,
        "status": "queued",
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "total_maps": len(req.maps),
        "progress": f"0/{len(req.maps)}",
        "results": []
    }
    background_tasks.add_task(run_async_batch_job, job_id, req.maps)
    return {
        "status": "queued",
        "job_id": job_id,
        "total_maps": len(req.maps)
    }

@app.get("/api/jobs/{job_id}/status")
def get_job_status(job_id: str):
    """
    Poll status of an asynchronous job
    """
    job = jobs_db.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "status": "success",
        "job_id": job_id,
        "job_status": job["status"],
        "progress": job.get("progress", "0/0"),
        "total_maps": job.get("total_maps", 0)
    }

@app.get("/api/jobs/{job_id}/results")
def get_job_results(job_id: str):
    """
    Retrieve results of a completed batch job
    """
    job = jobs_db.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["status"] != "completed":
        return {
            "status": "pending",
            "job_status": job["status"],
            "progress": job.get("progress", "0/0")
        }
    return {
        "status": "success",
        "job_id": job_id,
        "completed_at": job.get("completed_at"),
        "results": job.get("results", [])
    }

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8001))
    uvicorn.run(app, host="0.0.0.0", port=port)

