# Mentalyst frontend

A zero-build, accessible frontend for the Mentalyst FastAPI prediction service.

## Run locally

### 1. Backend

Use the project-local environment that has scikit-learn 1.10.0 (the version used by `Mental_Health_Model.pkl`):

```bash
.\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

On macOS/Linux:

```bash
.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

If `.venv` is missing:

```bash
python -m venv .venv --system-site-packages
.\.venv\Scripts\python -m pip install -r requirements.txt
```

The model must load successfully before `/predict` will work.

### 2. Frontend

From the project root:

```bash
python -m http.server 5173 --directory frontend
```

Open `http://localhost:5173`.

## Backend connection

The frontend posts to:

```text
POST http://127.0.0.1:8000/predict
```

If your backend runs elsewhere, set this before the module scripts load:

```html
<script>
  window.MENTALYST_API_BASE = "http://localhost:8000";
</script>
```

Your `main.py` allows all origins with `CORSMiddleware`, so local static serving works. If you later restrict CORS, allow `http://localhost:5173`.

## UI notes

- Header status pill performs a lightweight `GET /` check on load and after errors.
- Day/night mode follows the system preference on first visit, then remembers the user's choice in `localStorage`.
- On narrow screens the primary navigation collapses into an accessible `Menu` disclosure.
- “Balanced”, “Strained” and “Default” presets fill the form quickly.
- “View request payload” shows the exact JSON body sent to the API.
- The result card includes a score dial, empty/loading/error/score states, a last-run timestamp, and field-level 422 error mapping.

## Files

```text
frontend/
├── index.html   # semantic structure and real copy
├── styles.css   # design tokens, layout, states, responsive rules
├── app.js       # form state, presets, payload preview, result rendering
├── api.js       # payload construction, health check, /predict transport
└── README.md    # this file
```
