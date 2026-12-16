"""
DocKernel — Lightweight Python Product Inspector SDK
Mount in FastAPI / Starlette / Flask dev or staging apps to expose /__docos/manifest.
"""
import json
from datetime import datetime, timezone


def build_manifest(app_name="Python App", version="0.1.0", roles=None, routes=None, environment="development"):
    return {
        "sdk": "dockernel-inspector-python",
        "version": "0.1.0",
        "appName": app_name,
        "appVersion": version,
        "environment": environment,
        "roles": roles or ["admin", "user"],
        "routes": routes or [],
        "exposedAt": datetime.now(timezone.utc).isoformat(),
    }


def fastapi_middleware(app, app_name="FastAPI App", version="0.1.0", roles=None):
    """Attach /__docos/manifest endpoint to a FastAPI app."""
    @app.get("/__docos/manifest")
    async def _docos_manifest():
        discovered = [
            {"method": list(r.methods)[0] if getattr(r, "methods", None) else "GET", "path": r.path}
            for r in getattr(app, "routes", [])
            if getattr(r, "path", "").startswith("/") and r.path != "/__docos/manifest"
        ]
        return build_manifest(app_name=app_name, version=version, roles=roles, routes=discovered)

    return app


def wsgi_middleware(wsgi_app, app_name="Python WSGI App", version="0.1.0", roles=None, routes=None):
    """Wrap any WSGI app (Flask/Django) to serve /__docos/manifest."""
    def _wrapped(environ, start_response):
        if environ.get("PATH_INFO") == "/__docos/manifest" and environ.get("REQUEST_METHOD") == "GET":
            payload = json.dumps(build_manifest(app_name=app_name, version=version, roles=roles, routes=routes)).encode("utf-8")
            start_response("200 OK", [("Content-Type", "application/json; charset=utf-8")])
            return [payload]
        return wsgi_app(environ, start_response)

    return _wrapped
