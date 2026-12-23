# Mentalyst

**Read the week before it reads you.** Mentalyst turns eleven everyday student-habit signals into one clear score from 0 to 10 — with a calm, transparent interface and a FastAPI service backed by a trained regression pipeline.

> Built as a reflection aid for students and advisers. It is a snapshot of habits, not a diagnosis.

## Live links

| | Link |
| --- | --- |
| **Demo — wakes the backend, then opens the frontend** | https://mentalytics-frontend.vercel.app/start.html |
| **Frontend (Vercel)** | https://mentalytics-frontend.vercel.app/ |
| **Backend (Render)** | https://mentalytics-2.onrender.com |

**Use the Demo link when sharing the project.** The backend sleeps while idle on Render's free tier; `start.html` pings `/health` until the model is loaded, then automatically opens the frontend with `API online`.

---

## About the project

Students' routines — sleep, stress, study hours, screen time, physical activity — tend to move together, but it is hard to see the whole picture in raw numbers. Mentalyst collects those inputs in one form, sends them to a prediction service, and returns:

- a single **0–10 score** displayed on a dial and meter,
- a plain-language **interpretation band** (Needs attention / Mixed signals / Steady / Strong),
- **signal chips** highlighting the key inputs for that run,
- a **live JSON preview** of the exact request body being sent.

The interface has a day and night theme, quick profile presets, field-level validation, and clear empty / loading / error / success states.

## How the program is put together

```text
Browser (frontend/)                 FastAPI (main.py)                Model file
───────────────────                 ─────────────────                ──────────
index.html  ──┐
styles.css  ──┼─► api.js ── HTTP ──► GET  /health  ───────────────►  (status only)
app.js      ──┘              JSON    POST /predict ──► pandas DataFrame
config.js  ──► API base URL                              └─► joblib.load(
start.html ──► wakes backend first)                             Mental_Health_Model.pkl)
                                                          └─► pipeline.predict() ─► score
```

`main.py` loads `Mental_Health_Model.pkl` once at startup, validates incoming JSON with a Pydantic model (`StudentData`), builds a one-row `pandas.DataFrame`, and returns `{"predicted_Mental_Health_Score": <float>}`. CORS is open so the Vercel frontend can call the Render backend directly. `StaticFiles` is mounted last so the same server can also serve the frontend as a single app.

## What was used

| Purpose | Tool |
| --- | --- |
| Language | Python 3, HTML, CSS, vanilla JavaScript (ES modules) |
| Data handling | `numpy==2.5.5`, `pandas==3.1.1`, `scipy==1.18.1` |
| Preprocessing & regression | `scikit-learn==1.10.0`, `joblib==1.6.0` |
| API | `fastapi==0.165.0`, `uvicorn==0.54.0`, `pydantic==2.14.4` |
| Charts & notebook (training only) | `matplotlib`, `seaborn`, `jupyter`, `ipython` (see `requirements-notebook.txt`) |
| Frontend | Zero-build HTML + CSS custom properties + ES modules; Google Fonts (Fraunces, IBM Plex Sans) |
| Hosting | Vercel (frontend), Render with Docker (backend) |

Exact runtime pins live in `requirements.txt`. Keeping `scikit-learn` at `1.10.0` matters: the saved model pickle was produced with that version, and loading it with a different version causes unpickling errors.

## How the model was trained

All training, exploration, and export steps are in **`Mental_Health.ipynb`**, using **`Student Social Media And Mental Health Impact.csv`**.

### 1. The dataset

- 5,000 rows, 13 columns: `Age`, `Gender`, `Country`, `Academic_Level`, `Most_Used_Platform`, `Purpose_Of_Use`, `Avg_Daily_Usage_Hours`, `Daily_Unlocks`, `Study_Hours`, `Physical_Activity_Hours`, `Sleep_Hours_Per_Night`, `Stress_Level`, and the target `Mental_Health_Score`.
- No missing values.

### 2. Cleaning and exploration

- **Dropped `Country`** — 111 distinct values with no practical signal for the model. The API still accepts `Country` because the Pydantic schema requires it, but the DataFrame sent to the model leaves it out.
- **Removed 2 duplicate rows** → 4,998 rows.
- **Clipped negative values** in `Physical_Activity_Hours` and `Sleep_Hours_Per_Night` to `0`.
- Explored distributions, skewness, a correlation heatmap, stress-vs-score box plots, sleep-vs-score scatter plots, and IQR outlier counts.

### 3. Split before encoding

The data was split **80 / 20** into training and test sets (`train_test_split`, `random_state=42`) *before* any encoding, so the model never sees test-set categories during fitting.

### 4. Preprocessing pipeline

A `ColumnTransformer` routes each feature group through its own `Pipeline`:

| Columns | Transformation |
| --- | --- |
| `Study_Hours` (skewed) | `FunctionTransformer(np.log1p)` → `StandardScaler` |
| `Age`, `Avg_Daily_Usage_Hours`, `Daily_Unlocks`, `Physical_Activity_Hours`, `Sleep_Hours_Per_Night` | `StandardScaler` |
| `Stress_Level` | `OrdinalEncoder(categories=[['Low', 'Medium', 'High', 'Very High']])` — preserves the natural order |
| `Gender`, `Academic_Level`, `Purpose_Of_Use`, `Most_Used_Platform` | `OneHotEncoder(handle_unknown='ignore')` |

### 5. Comparing models

| Model | Train R² | Test R² | Train MAE | Test MAE | Test RMSE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Linear Regression (baseline) | 0.7124 | 0.7518 | 0.5389 | 0.5119 | 0.6561 |
| Random Forest (default) | 0.9822 | 0.8764 | 0.1259 | 0.3460 | 0.4631 |
| **Tuned Random Forest (saved)** | 0.9730 | 0.8725 | 0.1595 | 0.3568 | 0.4702 |

`RandomizedSearchCV` (5-fold, scoring `r²`, 54 parameter combinations) selected:

```python
{"n_estimators": 200, "max_depth": 15, "min_samples_split": 2, "min_samples_leaf": 1}
```

The default Random Forest edged out the tuned one slightly on the test set, but the tuned pipeline was chosen as the final artifact and exported with:

```python
joblib.dump(rf_best_pipeline, "Mental_Health_Model.pkl")
```

The full fitted pipeline (preprocessing + regressor) is saved in one file, so the API only needs to call `.predict()` on a raw input row.

## Run it on your machine

### Prerequisites

- Python 3.10+ with `pip`
- Node is **not** required — the frontend needs no build step

### 1. Set up the Python environment

The pickle must be loaded with `scikit-learn==1.10.0`, so install the pinned runtime requirements.

**Windows (PowerShell):**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Start the API

**Windows:**

```powershell
.\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**macOS / Linux:**

```bash
.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Or run `.\run_local.ps1` on Windows.

### 3. Open the app

- **Simplest:** visit **http://127.0.0.1:8000** — the API serves `frontend/` directly on the same origin.
- **Separate frontend server** (useful while editing HTML/CSS/JS):

  ```bash
  python -m http.server 5173 --directory frontend
  ```

  Then visit **http://127.0.0.1:5173**. `frontend/config.js` is set to `""` by default for local use, which resolves to `http://127.0.0.1:8000`.

### 4. Optional: re-run the training notebook

```powershell
pip install -r requirements-notebook.txt
jupyter notebook Mental_Health.ipynb
```

Run the cells in order; the last training cell writes `Mental_Health_Model.pkl`.

## API reference

### `GET /health`

```json
{"status": "ok"}
```

### `POST /predict`

```json
{
  "Age": 21,
  "Gender": "Male",
  "Country": "Other",
  "Academic_Level": "Undergraduate",
  "Most_Used_Platform": "Facebook",
  "Purpose_Of_Use": "Networking",
  "Avg_Daily_Usage_Hours": 4,
  "Daily_Unlocks": 134,
  "Study_Hours": 4.5,
  "Physical_Activity_Hours": 2.2,
  "Sleep_Hours_Per_Night": 6.7,
  "Stress_Level": "Medium"
}
```

Response:

```json
{"predicted_Mental_Health_Score": 6.712797541407967}
```

Allowed categories and numeric bounds are defined by `StudentData` in `main.py`. Invalid values return HTTP `422` with per-field details, which the form displays next to the offending input.

Try it directly:

```bash
curl -X POST https://mentalytics-2.onrender.com/predict \
  -H "Content-Type: application/json" \
  -d '{"Age":21,"Gender":"Male","Country":"Other","Academic_Level":"Undergraduate","Most_Used_Platform":"Facebook","Purpose_Of_Use":"Networking","Avg_Daily_Usage_Hours":4,"Daily_Unlocks":134,"Study_Hours":4.5,"Physical_Activity_Hours":2.2,"Sleep_Hours_Per_Night":6.7,"Stress_Level":"Medium"}'
```

## Deployment notes

- **Backend on Render:** Docker image built from `Dockerfile` / `Procfile`, installing `requirements.txt`. Copies `main.py`, `frontend/`, and `Mental_Health_Model.pkl` into the image.
- **Frontend on Vercel:** Root Directory `frontend`, Framework Preset `Other`, Build Command and Output Directory left empty. `frontend/config.js` sets `window.MENTALYST_API_BASE` to the Render URL.
- **Wake-up page:** `frontend/start.html` polls `/health` on the configured backend and redirects to `/` once it answers, so a sleeping backend shows a clear **"Waking the backend…"** screen instead of an offline error.
- **Free-tier cold starts:** after inactivity, the first request can take 20–60s while the ~59 MB model loads. The app's status pill shows `Waking API…` and retries automatically; it can also be clicked to recheck. For instant first loads, add a keep-awake ping to `/health` or use a paid Render instance.

## Project files

```text
Mentalyst/
├── main.py                                  # FastAPI app
├── Mental_Health_Model.pkl                  # Saved regression pipeline (~59 MB)
├── Mental_Health.ipynb                      # EDA, training, tuning, export
├── Student Social Media And Mental Health Impact.csv
├── requirements.txt                         # Runtime dependencies
├── requirements-notebook.txt                # Notebook-only dependencies
├── Dockerfile / Procfile / .dockerignore    # Render deployment
├── run_local.ps1                            # Windows local-start helper
└── frontend/
    ├── index.html                           # Main interface
    ├── start.html                           # Backend wake-up entry page
    ├── styles.css                           # Design tokens, themes, layout
    ├── app.js                               # UI state and result rendering
    ├── api.js                               # Request building and transport
    ├── config.js                            # API base URL override
    └── README.md                            # Frontend notes
```
