"""
app.py — Hugging Face Spaces Entrypoint (Gradio Server + FastAPI AI Backend)
Must import `spaces` before any torch/CUDA-touching imports (including easyocr).
"""

import os
import sys

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

try:
    import spaces
    IS_ZERO_GPU = True
except ImportError:
    IS_ZERO_GPU = False

    class _NoSpaces:
        @staticmethod
        def GPU(*args, **kwargs):
            if args and callable(args[0]):
                return args[0]

            def deco(fn):
                return fn

            return deco

    spaces = _NoSpaces()  # type: ignore

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from starlette.staticfiles import StaticFiles
from gradio import Server

from backend.main import (
    health_check,
    analyze_profile,
    detect_regions,
    batch_detect,
    segment_point,
    save_project,
    list_projects,
    load_project,
    delete_project,
    create_batch_job,
    get_job_status,
    get_job_results,
)

app = Server(title="AI Image Map Editor — Detection & Editor Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register FastAPI backend routes on the Gradio Server instance
app.add_api_route("/api/health", health_check, methods=["GET"])
app.add_api_route("/api/analyze-profile", analyze_profile, methods=["POST"])
app.add_api_route("/api/detect-regions", detect_regions, methods=["POST"])
app.add_api_route("/api/batch-detect", batch_detect, methods=["POST"])
app.add_api_route("/api/segment-point", segment_point, methods=["POST"])
app.add_api_route("/api/projects/save", save_project, methods=["POST"])
app.add_api_route("/api/projects/list", list_projects, methods=["GET"])
app.add_api_route("/api/projects/{project_id}", load_project, methods=["GET"])
app.add_api_route("/api/projects/{project_id}", delete_project, methods=["DELETE"])
app.add_api_route("/api/jobs/batch-detect", create_batch_job, methods=["POST"])
app.add_api_route("/api/jobs/{job_id}/status", get_job_status, methods=["GET"])
app.add_api_route("/api/jobs/{job_id}/results", get_job_results, methods=["GET"])


@spaces.GPU(duration=15)
def _zerogpu_ping() -> dict:
    """ZeroGPU availability check."""
    return {"status": "ok"}


@app.api(name="gpu_status")
def gpu_status() -> dict:
    """Check ZeroGPU availability."""
    return _zerogpu_ping()


if IS_ZERO_GPU:
    spaces.GPU(lambda: None)

# Serve interactive frontend assets for live Space demo
for folder in ("css", "js", "Map", "projects", "exports"):
    folder_path = os.path.join(PROJECT_ROOT, folder)
    if os.path.isdir(folder_path):
        app.mount(f"/{folder}", StaticFiles(directory=folder_path), name=folder)


@app.get("/", response_class=HTMLResponse)
async def homepage():
    """Serve the interactive AI Image Map Editor frontend."""
    index_path = os.path.join(PROJECT_ROOT, "index.html")
    with open(index_path, "r", encoding="utf-8") as f:
        return f.read()


demo = app

if __name__ == "__main__":
    demo.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", 7860)),
        ssr_mode=False,
        show_error=True,
    )
